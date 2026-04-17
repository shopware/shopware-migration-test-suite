import { randomBytes } from 'node:crypto';
import {
    writeComposeFile,
    composeUp,
    composeDown,
    getContainerPort,
    getContainerLogs,
    removeComposeFile,
} from 'src/core/docker.ts';
import {
    waitForTargetApi,
    waitForSourceReady,
    waitForTargetConsole,
    installPlugin,
    startMessengerConsumer,
    TARGET_ADMIN_USER,
    TARGET_ADMIN_PASSWORD,
} from 'src/target/setup.ts';
import { resolveSourceSystem } from 'src/sources/registry.ts';
import { log, formatError } from 'src/lib/utils.ts';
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
    const source = resolveSourceSystem(config.source.type);

    source.validateVersion(config.source.version);

    const runId = randomBytes(4).toString('hex');
    const projectName = `mts-${runId}`;
    const sourceContainerName = `mts-source-${runId}`;
    const targetContainerName = `mts-target-${runId}`;

    log(
        `Creating environment [run=${runId}] source=${config.source.type}:${config.source.version} target=${config.target.version}`
    );

    const composePath = await writeComposeFile({
        projectName,
        sourceContainerName,
        targetContainerName,
        sourceType: config.source.type,
        sourceBuildArgs: source.buildArgs(config.source.version),
        sourceEnvVars: source.envVars(config.source.version),
        targetVersion: config.target.version,
    });

    const teardown = async () => {
        log('Tearing down environment');

        await composeDown(composePath, projectName);
        await removeComposeFile(composePath);
    };

    onTeardownReady?.(teardown);

    try {
        log('Building source image and starting containers...');
        await composeUp(composePath, projectName);
        log('Containers started', 'success');

        const [sourcePort, targetPort] = await Promise.all([
            getContainerPort(sourceContainerName, 80),
            getContainerPort(targetContainerName, 80),
        ]);

        const sourceUrl = `http://localhost:${sourcePort}`;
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
            sourceUrl,
            sourceInternalUrl: `http://${sourceContainerName}:80`,
            targetUrl,
            targetAdminUser: TARGET_ADMIN_USER,
            targetAdminPassword: TARGET_ADMIN_PASSWORD,
            sourceContainerName,
            targetContainerName,
            sourceProfileName: source.profileName(config.source.version),
            sourceGatewayName:
                config.source.gatewayName ?? source.defaultGateway,
            sourceApiKey: credentials.apiKey,
            sourceApiUsername: credentials.apiUsername,
        };

        log('Environment ready', 'success');

        return { connection, teardown };
    } catch (error) {
        log(`Environment setup failed: ${formatError(error)}`, 'error');

        await Promise.allSettled([
            getContainerLogs(sourceContainerName).then((l) => {
                log(`\n--- source container logs ---\n${l}\n---`);
            }),
            getContainerLogs(targetContainerName).then((l) => {
                log(`\n--- target container logs ---\n${l}\n---`);
            }),
        ]);

        await teardown().catch(() => {});

        throw error;
    }
}
