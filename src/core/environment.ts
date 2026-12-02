import { randomBytes } from 'node:crypto';
import {
    writeComposeFile,
    composeUp,
    composeDown,
    getContainerPort,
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
import { sources } from 'src/sources/index.ts';
import {
    log,
    formatError,
    ANSI,
    printBox,
    sectionHeader,
} from 'src/lib/utils.ts';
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
        `Migration Run #${runId}`,
        `${config.source.type}  ${config.source.version}  ->  ${config.target.version}`,
    ]);

    log(sectionHeader('Environment'));

    const sourceBuildArgs = await source.buildArgs(config.source.version);

    log(
        `  Source build: ${Object.entries(sourceBuildArgs)
            .map(([key, value]) => `${key}=${value}`)
            .join(' ')}`
    );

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
        log('\nTearing down environment...');

        await composeDown(composePath, projectName);
        await removeComposeFile(composePath);
    };

    onTeardownReady?.(teardown);

    try {
        await composeUp(composePath, projectName);
        log(`  ${ANSI.green}✓${ANSI.reset} Containers started`);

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
            sourceGatewayName: source.gatewayName,
            sourceApiKey: credentials.apiKey,
            sourceApiUsername: credentials.apiUsername,
        };

        log(`  ${ANSI.green}✓${ANSI.reset} Environment ready`);

        return { connection, teardown };
    } catch (error) {
        log(`Environment setup failed: ${formatError(error)}`, 'error');

        await teardown().catch(() => {});

        throw error;
    }
}
