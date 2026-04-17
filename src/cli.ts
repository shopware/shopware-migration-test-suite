import { parseArgs } from 'node:util';
import { createEnvironment } from 'src/index.ts';
import { runMigration } from 'src/core/runner.ts';
import {
    formatError,
    formatDuration,
    log,
    ANSI,
    sectionHeader,
} from 'src/lib/utils.ts';

const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
        source: { type: 'string' },
        target: { type: 'string' },
        plugin: { type: 'string' },
        output: { type: 'string' },
    },
});

let activeTeardown: (() => Promise<void>) | undefined;

process.on('SIGINT', () => void cleanup(130));
process.on('SIGTERM', () => void cleanup(143));

async function cleanup(exitCode: number): Promise<never> {
    await activeTeardown?.().catch(() => {});
    process.exit(exitCode);
}

function parseColonPair(
    flag: string,
    raw: string | undefined
): [string, string] {
    if (!raw) {
        throw new Error(`Missing required flag: --${flag}`);
    }

    const idx = raw.indexOf(':');

    if (idx === -1) {
        throw new Error(
            `--${flag} must be in the form name:version, got: ${raw}`
        );
    }

    return [raw.slice(0, idx), raw.slice(idx + 1)];
}

async function main(): Promise<void> {
    const [sourceType, sourceVersion] = parseColonPair('source', values.source);
    const [pluginName, pluginVersion] = parseColonPair('plugin', values.plugin);

    if (!values.target) {
        throw new Error('Missing required flag: --target');
    }

    const outputDir = values.output ?? './output';

    const environment = await createEnvironment(
        {
            source: { type: sourceType as never, version: sourceVersion },
            target: {
                version: values.target,
                plugin: { name: pluginName, version: pluginVersion },
            },
            outputDir,
        },
        (teardown) => {
            activeTeardown = teardown;
        }
    );

    try {
        const result = await runMigration({
            connection: environment.connection,
            outputDir,
        });

        log(sectionHeader('Result'));

        const statusColor = result.success ? ANSI.green : ANSI.red;
        const statusText = result.success ? 'SUCCESS' : 'FAILURE';
        log(`  ${statusColor}${ANSI.bold}${statusText}${ANSI.reset}`);
        log(`  ${'Duration:'.padEnd(19)}${formatDuration(result.elapsedMs)}`);
        log(`  ${'Run ID:'.padEnd(19)}${result.runId}`);
        log(`  ${'Unresolved errors:'.padEnd(19)}${result.unresolvedErrors}`);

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
