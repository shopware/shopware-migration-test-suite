import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createEnvironment } from 'src/index.ts';
import { runMigration } from 'src/core/runner.ts';
import {
    formatError,
    formatDuration,
    log,
    ANSI,
    parseNameVersion,
    sectionHeader,
} from 'src/lib/utils.ts';
import { environmentConfigSchema } from 'src/types.ts';

const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
        source: { type: 'string' },
        target: { type: 'string' },
        plugin: { type: 'string' },
        'plugin-path': { type: 'string' },
        output: { type: 'string' },
        'allow-log-code': { type: 'string', multiple: true },
    },
});

const LOCAL_PLUGIN_VERSION = 'local';

let activeTeardown: (() => Promise<void>) | undefined;

process.on('SIGINT', () => void cleanup(130));
process.on('SIGTERM', () => void cleanup(143));

async function cleanup(exitCode: number): Promise<never> {
    await activeTeardown?.().catch(() => {});
    process.exit(exitCode);
}

function pluginFromFlags(): {
    name: string;
    version: string;
    localPath?: string;
} {
    const pluginPath = values['plugin-path'];

    if (!pluginPath) {
        return parseNameVersion('plugin', values.plugin);
    }

    if (!values.plugin) {
        throw new Error('Missing required flag: --plugin');
    }

    return {
        name: values.plugin,
        version: LOCAL_PLUGIN_VERSION,
        localPath: resolve(pluginPath),
    };
}

async function main(): Promise<void> {
    const source = parseNameVersion('source', values.source);
    const plugin = pluginFromFlags();

    if (!values.target) {
        throw new Error('Missing required flag: --target');
    }

    const outputDir = values.output ?? './output';

    const config = environmentConfigSchema.parse({
        source: {
            type: source.name,
            version: source.version,
        },
        target: {
            version: values.target,
            plugin,
        },
        outputDir,
    });

    const environment = await createEnvironment(config, (teardown) => {
        activeTeardown = teardown;
    });

    try {
        const result = await runMigration({
            connection: environment.connection,
            outputDir,
            allowedLogCodes: values['allow-log-code'],
            expectedEntityCounts: environment.expectedEntityCounts,
        });

        log(sectionHeader('Result'));

        const statusColor = result.success ? ANSI.green : ANSI.red;
        const statusText = result.success ? 'SUCCESS' : 'FAILURE';
        log(`  ${statusColor}${ANSI.bold}${statusText}${ANSI.reset}`);
        log(`  ${'Duration:'.padEnd(19)}${formatDuration(result.elapsedMs)}`);
        log(`  ${'Run ID:'.padEnd(19)}${result.runId}`);
        log(`  ${'Unresolved errors:'.padEnd(19)}${result.unresolvedErrors}`);

        log(sectionHeader('Entity counts'));

        for (const count of result.entityCounts) {
            const color =
                count.migrated === count.expected ? ANSI.green : ANSI.red;

            log(
                `  ${count.entity.padEnd(19)}${color}${count.migrated}${ANSI.reset} / ${count.expected}`
            );
        }

        log(sectionHeader('Artifacts'));
        log(
            `  ${'state-history'.padEnd(13)}  ${result.artifacts.stateHistoryPath}`
        );
        log(`  ${'raw-logs'.padEnd(13)}  ${result.artifacts.rawLogsPath}`);

        if (!result.success) {
            process.exitCode = 1;
        }
    } finally {
        await environment.teardown();
        activeTeardown = undefined;
    }
}

main().catch((error) => {
    log(`Fatal: ${formatError(error)}`, 'error');
    process.exitCode = 1;
});
