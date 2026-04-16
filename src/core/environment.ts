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
import { resolveSourceSystem } from 'src/sources/registry.ts';
import { debugLog, formatError } from 'src/core/utils.ts';
import { environmentConfigSchema } from 'src/core/types.ts';
import type {
    EnvironmentConfig,
    Environment,
    ConnectionInfo,
} from 'src/core/types.ts';

export async function createEnvironment(
    rawConfig: EnvironmentConfig
): Promise<Environment> {
    const config = environmentConfigSchema.parse(rawConfig);
    const source = resolveSourceSystem(config.source.type);

    source.validateVersion(config.source.version);

    const runId = randomBytes(4).toString('hex');
    const projectName = `mts-${runId}`;
    const sourceContainerName = `mts-source-${runId}`;
    const targetContainerName = `mts-target-${runId}`;

    debugLog(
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
        debugLog('Tearing down environment');

        await composeDown(composePath, projectName);
        await removeComposeFile(composePath);
    };

    try {
        await composeUp(composePath, projectName);

        const [sourcePort, targetPort] = await Promise.all([
            getContainerPort(sourceContainerName, 80),
            getContainerPort(targetContainerName, 80),
        ]);

        const sourceUrl = `http://localhost:${sourcePort}`;
        const targetUrl = `http://localhost:${targetPort}`;

        await Promise.all([
            waitForTargetApi(targetUrl),
            waitForSourceReady(sourceContainerName),
        ]);

        await waitForTargetConsole(targetContainerName);
        await installPlugin(targetContainerName, config.target.plugin);
        await startMessengerConsumer(targetContainerName);

        const credentials = source.credentials();

        const connection: ConnectionInfo = {
            sourceUrl,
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

        debugLog('Environment ready');

        return { connection, teardown };
    } catch (error) {
        debugLog(`Environment setup failed: ${formatError(error)}`);

        await teardown().catch(() => {});

        throw error;
    }
}
