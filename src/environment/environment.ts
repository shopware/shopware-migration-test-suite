import { randomBytes } from 'node:crypto';
import {
    assertContainerRunning,
    dockerExec,
    writeComposeFile,
    composeUp,
    composeDown,
    getContainerPort,
    removeComposeFile,
} from 'src/environment/docker.ts';
import {
    waitForTargetApi,
    waitForTargetConsole,
    installPlugin,
    startMessengerConsumer,
    TARGET_ADMIN_USER,
    TARGET_ADMIN_PASSWORD,
} from 'src/target/setup.ts';
import { sources } from 'src/sources/index.ts';
import { retry } from 'src/lib/utils.ts';
import {
    heartbeat,
    log,
    LogType,
    printBox,
    sectionHeader,
} from 'src/output/log.ts';
import { environmentConfigSchema } from 'src/types.ts';
import type {
    EnvironmentConfig,
    Environment,
    ConnectionInfo,
} from 'src/types.ts';

export async function createEnvironment(
    rawConfig: EnvironmentConfig,
    onTeardownReady?: (teardown: () => Promise<void>) => void
): Promise<Environment> {
    const config = environmentConfigSchema.parse(rawConfig);
    const source = sources[config.source.type];

    source.validateVersion(config.source.version);

    const runId = randomBytes(4).toString('hex');
    const projectName = `mts-${runId}`;
    const sourceContainerName = `mts-source-${runId}`;
    const targetContainerName = `mts-target-${runId}`;

    printBox([
        `Run ${runId}`,
        `${config.source.type} ${config.source.version}  ->  ${config.target.version}`,
        `${config.target.plugin.name} ${config.target.plugin.version}`,
    ]);

    log(sectionHeader('Environment'));

    const sourceBuildArgs = await source.buildArgs(config.source.version);

    const composePath = await writeComposeFile({
        projectName,
        sourceContainerName,
        targetContainerName,
        sourceType: config.source.type,
        sourceBuildArgs,
        sourceEnvVars: source.envVars(config.source.version),
        targetVersion: config.target.version,
    });

    const teardown = async () => {
        const startedAt = Date.now();

        log(sectionHeader('Teardown'));

        await composeDown(composePath, projectName);
        await removeComposeFile(composePath);

        log('Containers removed', LogType.Done, Date.now() - startedAt);
    };

    onTeardownReady?.(teardown);

    try {
        await composeUp(composePath, projectName);
        log('Containers started', LogType.Done);

        const targetPort = await getContainerPort(targetContainerName, 80);
        const targetUrl = `http://localhost:${targetPort}`;

        await Promise.all([
            waitForTargetApi(targetUrl, targetContainerName),
            waitForSourceReady(sourceContainerName),
        ]);

        await waitForTargetConsole(targetContainerName);
        await installPlugin(targetContainerName, config.target.plugin);
        await startMessengerConsumer(targetContainerName);

        const credentials = source.credentials();

        const connection: ConnectionInfo = {
            sourceInternalUrl: `http://${sourceContainerName}:80`,
            targetUrl,
            targetAdminUser: TARGET_ADMIN_USER,
            targetAdminPassword: TARGET_ADMIN_PASSWORD,
            sourceContainerName,
            targetContainerName,
            sourceProfileName: source.profileName(config.source.version),
            sourceGatewayName: source.gatewayName,
            sourceApiKey: credentials.apiKey,
            sourceApiUsername: credentials.apiUsername,
        };

        log('Environment ready', LogType.Done);

        return {
            connection,
            expectedEntityCounts: source.expectedEntityCounts,
            scenarios: source.scenarios,
            teardown,
        };
    } catch (error) {
        await teardown().catch(() => {});

        throw error;
    }
}

async function waitForSourceReady(containerName: string): Promise<void> {
    await retry(
        async () => {
            await assertContainerRunning(containerName, 'Source');

            const result = await dockerExec(
                containerName,
                'test -f /tmp/source-ready'
            );

            if (result.exitCode !== 0) {
                throw new Error('Source not ready');
            }
        },
        120,
        5_000,
        heartbeat('Source initializing')
    );

    log('Source ready', LogType.Done);
}
