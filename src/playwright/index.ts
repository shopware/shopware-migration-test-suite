import 'src/sources/index.ts';

import { createEnvironment } from 'src/core/environment.ts';
import type { ConnectionInfo, EnvironmentConfig } from 'src/types.ts';

/**
 * Environment variable names set by globalSetup for test files to consume.
 *
 * @example
 * import { MTS_ENV } from 'shopware-migration-test-suite/playwright';
 * const targetUrl = process.env[MTS_ENV.TARGET_URL];
 */
export const MTS_ENV = {
    SOURCE_URL: 'MTS_SOURCE_URL',
    SOURCE_INTERNAL_URL: 'MTS_SOURCE_INTERNAL_URL',
    TARGET_URL: 'MTS_TARGET_URL',
    TARGET_ADMIN_USER: 'MTS_TARGET_ADMIN_USER',
    TARGET_ADMIN_PASSWORD: 'MTS_TARGET_ADMIN_PASSWORD',
    SOURCE_API_KEY: 'MTS_SOURCE_API_KEY',
    SOURCE_API_USERNAME: 'MTS_SOURCE_API_USERNAME',
} as const;

/**
 * Factory for when you want to pass config directly in playwright.config.ts.
 *
 * @example
 * // playwright.config.ts
 * import { createGlobalSetup } from 'shopware-migration-test-suite/playwright';
 *
 * export default {
 *   globalSetup: createGlobalSetup({
 *     source: { type: 'shopware5', version: '5.7.14' },
 *     target: { version: '6.7.2.2', plugin: { name: 'SwagMigrationAssistant', version: '16.2.0' } },
 *   }),
 * };
 */
export function createGlobalSetup(
    config: EnvironmentConfig
): () => Promise<() => Promise<void>> {
    return async () => {
        const environment = await createEnvironment(config);
        applyEnvVars(environment.connection);
        return environment.teardown;
    };
}

/**
 * Convenience globalSetup that reads config from env vars.
 *
 * Required env vars:
 *   MTS_SOURCE  — e.g. "shopware5:5.7.14"
 *   MTS_TARGET  — e.g. "6.7.2.2"
 *   MTS_PLUGIN  — e.g. "SwagMigrationAssistant:16.2.0"
 *
 * Optional:
 *   MTS_OUTPUT  — output directory (default: "./output")
 *
 * @example
 * // playwright.config.ts
 * import { migrationGlobalSetup } from 'shopware-migration-test-suite/playwright';
 *
 * export default { globalSetup: migrationGlobalSetup };
 */
export async function migrationGlobalSetup(): Promise<() => Promise<void>> {
    const environment = await createEnvironment(parseEnvConfig());
    applyEnvVars(environment.connection);
    return environment.teardown;
}

function applyEnvVars(c: ConnectionInfo): void {
    // Aliases consumed by @shopware-ag/acceptance-test-suite and playwright.config.ts
    process.env['APP_URL'] = c.targetUrl;
    process.env['SHOPWARE_ADMIN_USERNAME'] = c.targetAdminUser;
    process.env['SHOPWARE_ADMIN_PASSWORD'] = c.targetAdminPassword;

    // MTS-namespaced vars for custom fixtures
    process.env[MTS_ENV.SOURCE_URL] = c.sourceUrl;
    process.env[MTS_ENV.SOURCE_INTERNAL_URL] = c.sourceInternalUrl;
    process.env[MTS_ENV.TARGET_URL] = c.targetUrl;
    process.env[MTS_ENV.TARGET_ADMIN_USER] = c.targetAdminUser;
    process.env[MTS_ENV.TARGET_ADMIN_PASSWORD] = c.targetAdminPassword;
    process.env[MTS_ENV.SOURCE_API_KEY] = c.sourceApiKey;
    process.env[MTS_ENV.SOURCE_API_USERNAME] = c.sourceApiUsername;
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

    return {
        source: { type: sourceType as never, version: sourceVersion },
        target: {
            version: requireEnv('MTS_TARGET'),
            plugin: { name: pluginName, version: pluginVersion },
        },
        outputDir: process.env.MTS_OUTPUT,
    };
}

function requireEnv(key: string): string {
    const val = process.env[key];

    if (!val) throw new Error(`Missing required env var: ${key}`);

    return val;
}

function splitColon(key: string, val: string): [string, string] {
    const idx = val.indexOf(':');

    if (idx === -1)
        throw new Error(`${key} must be "name:version", got: ${val}`);

    return [val.slice(0, idx), val.slice(idx + 1)];
}
