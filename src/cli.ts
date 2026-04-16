import { parseArgs } from 'node:util';
import { createEnvironment } from 'src/index.ts';
import { runMigration } from 'src/core/runner.ts';
import { formatError, log, errorLog } from 'src/lib/utils.ts';

const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
        source: { type: 'string' },
        target: { type: 'string' },
        plugin: { type: 'string' },
        output: { type: 'string' },
    },
});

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

    const environment = await createEnvironment({
        source: { type: sourceType as never, version: sourceVersion },
        target: {
            version: values.target,
            plugin: { name: pluginName, version: pluginVersion },
        },
        outputDir,
    });

    try {
        const result = await runMigration({
            connection: environment.connection,
            outputDir,
        });

        log(`\nMigration ${result.success ? 'PASSED' : 'FAILED'}`);
        log(`  Run ID:            ${result.runId}`);
        log(`  Unresolved errors: ${result.unresolvedErrors}`);
        log(`  State history:     ${result.artifacts.stateHistoryPath}`);
        log(`  Raw logs:          ${result.artifacts.rawLogsPath}`);

        if (!result.success) {
            process.exitCode = 1;
        }
    } finally {
        await environment.teardown();
    }
}

main().catch((error) => {
    errorLog(`Fatal: ${formatError(error)}`);
    process.exitCode = 1;
});
