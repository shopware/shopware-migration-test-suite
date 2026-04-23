import 'src/sources/index.ts';

import { createEnvironment } from 'src/core/environment.ts';
import type { EnvironmentConfig } from 'src/types.ts';

export const MTS_ENV = {
    SOURCE_URL: 'MTS_SOURCE_URL',
    SOURCE_INTERNAL_URL: 'MTS_SOURCE_INTERNAL_URL',
    TARGET_URL: 'MTS_TARGET_URL',
    TARGET_ADMIN_USER: 'MTS_TARGET_ADMIN_USER',
    TARGET_ADMIN_PASSWORD: 'MTS_TARGET_ADMIN_PASSWORD',
    SOURCE_API_KEY: 'MTS_SOURCE_API_KEY',
    SOURCE_API_USERNAME: 'MTS_SOURCE_API_USERNAME',
    SOURCE_PROFILE_NAME: 'MTS_SOURCE_PROFILE_NAME',
    SOURCE_GATEWAY_NAME: 'MTS_SOURCE_GATEWAY_NAME',
} as const;

/**
 * Boots the environment and streams connection info as KEY=VALUE lines to stdout,
 * then waits for SIGTERM before tearing down.
 *
 * Used by global-setup-mts.mjs (node) which spawns this package as a Bun subprocess.
 * Call from a thin entry-point script: `import { exportAndWait } from '...'; await exportAndWait();`
 */
export async function exportAndWait(): Promise<void> {
    const environment = await createEnvironment(parseEnvConfig());
    const c = environment.connection;

    const vars: Record<string, string> = {
        APP_URL: c.targetUrl,
        SHOPWARE_ADMIN_USERNAME: c.targetAdminUser,
        SHOPWARE_ADMIN_PASSWORD: c.targetAdminPassword,
        [MTS_ENV.SOURCE_URL]: c.sourceUrl,
        [MTS_ENV.SOURCE_INTERNAL_URL]: c.sourceInternalUrl,
        [MTS_ENV.TARGET_URL]: c.targetUrl,
        [MTS_ENV.TARGET_ADMIN_USER]: c.targetAdminUser,
        [MTS_ENV.TARGET_ADMIN_PASSWORD]: c.targetAdminPassword,
        [MTS_ENV.SOURCE_API_KEY]: c.sourceApiKey,
        [MTS_ENV.SOURCE_API_USERNAME]: c.sourceApiUsername,
        [MTS_ENV.SOURCE_PROFILE_NAME]: c.sourceProfileName,
        [MTS_ENV.SOURCE_GATEWAY_NAME]: c.sourceGatewayName,
    };

    for (const [k, v] of Object.entries(vars)) {
        process.stdout.write(`${k}=${v}\n`);
    }

    // empty line signals readiness to the node parent
    process.stdout.write('\n');

    await new Promise<void>((resolve) =>
        process.on('SIGTERM', () => resolve())
    );

    await environment.teardown();
}

function parseEnvConfig(): EnvironmentConfig {
    const [sourceType, sourceVersion] = splitColon(
        'MTS_SOURCE',
        requireEnv('MTS_SOURCE')
    );

    const [pluginName, pluginVersion] = splitColon(
        'MTS_PLUGIN',
        requireEnv('MTS_PLUGIN')
    );

    const pluginLocalPath = process.env.MTS_PLUGIN_PATH;

    return {
        source: { type: sourceType as never, version: sourceVersion },
        target: {
            version: requireEnv('MTS_TARGET'),
            plugin: {
                name: pluginName,
                version: pluginVersion,
                ...(pluginLocalPath ? { localPath: pluginLocalPath } : {}),
            },
        },
        outputDir: process.env.MTS_OUTPUT,
    };
}

function requireEnv(key: string): string {
    const val = process.env[key];

    if (!val) {
        throw new Error(`Missing required env var: ${key}`);
    }

    return val;
}

function splitColon(key: string, val: string): [string, string] {
    const idx = val.indexOf(':');

    if (idx === -1) {
        throw new Error(`${key} must be "name:version", got: ${val}`);
    }

    return [val.slice(0, idx), val.slice(idx + 1)];
}

if (import.meta.main) {
    await exportAndWait();
}
