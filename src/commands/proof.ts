import { appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createEnvironment } from 'src/index.ts';
import {
    entityCountLines,
    failingLogLines,
    failureReasons,
    jobSummary,
    type RunDescription,
} from 'src/core/report.ts';
import { runMigration } from 'src/core/runner.ts';
import {
    ANSI,
    elapsedSinceStart,
    formatDuration,
    formatError,
    log,
    parseNameVersion,
    sectionHeader,
} from 'src/lib/utils.ts';
import { environmentConfigSchema, type MigrationResult } from 'src/types.ts';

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

        const run: RunDescription = {
            title: `${source.name} ${source.version} -> ${values.target}`,
            plugin: `${plugin.name} ${plugin.version}`,
            totalMs: elapsedSinceStart(),
        };

        printResult(result, run, outputDir);
        await writeJobSummary(result, run);

        if (!result.success) {
            process.exitCode = 1;
        }
    } finally {
        await environment.teardown();
        activeTeardown = undefined;
    }
}

function printResult(
    result: MigrationResult,
    run: RunDescription,
    outputDir: string
): void {
    log(sectionHeader('Entity counts'));
    printLines(entityCountLines(result.entityCounts));

    if (result.failingLogGroups.length > 0) {
        log(sectionHeader('Failing logs'));
        printLines(failingLogLines(result.failingLogGroups));
    }

    const statusColor = result.success ? ANSI.green : ANSI.red;
    const status = result.success ? 'SUCCESS' : 'FAILURE';
    const reasons = failureReasons(result).join(', ');

    log(sectionHeader('Result'));
    log(
        `  ${statusColor}${ANSI.bold}${status}${ANSI.reset}  ${reasons}`.trimEnd()
    );
    log(
        `  Migration ${formatDuration(result.elapsedMs)}, total ${formatDuration(run.totalMs)}`
    );
    log(`  Plugin run ${result.runId}`);
    log(`  Output ${resolve(outputDir)}`);
}

function printLines(lines: string[]): void {
    for (const line of lines) {
        log(line);
    }
}

async function writeJobSummary(
    result: MigrationResult,
    run: RunDescription
): Promise<void> {
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;

    if (!summaryPath) {
        return;
    }

    await appendFile(summaryPath, jobSummary(result, run));
}

main().catch((error) => {
    log(`Fatal: ${formatError(error)}`, 'error');
    process.exitCode = 1;
});
