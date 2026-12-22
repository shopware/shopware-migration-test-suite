import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { createEnvironment } from 'src/index.ts';
import { formatError, parseNameVersion } from 'src/lib/utils.ts';
import { runMigration } from 'src/migration/runner.ts';
import { elapsedSinceStart, log, LogType } from 'src/output/log.ts';
import {
    appendJobSummary,
    errorSummary,
    jobSummary,
    printResult,
    type RunDescription,
} from 'src/output/report.ts';
import { type EnvironmentConfig, environmentConfigSchema } from 'src/types.ts';

type RunLabel = Omit<RunDescription, 'totalMs'>;

const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
        source: { type: 'string' },
        target: { type: 'string' },
        plugin: { type: 'string' },
        'plugin-path': { type: 'string' },
        output: { type: 'string' },
        'allow-log-code': { type: 'string', multiple: true },
        scenarios: { type: 'boolean' },
        keep: { type: 'boolean' },
    },
});

const LOCAL_PLUGIN_VERSION = 'local';
const BUFFERED_INPUT_MS = 200;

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

    const label: RunLabel = {
        title: `${source.name} ${source.version} -> ${values.target}`,
        plugin: `${plugin.name} ${plugin.version}`,
    };

    try {
        await prove(config, outputDir, label);
    } catch (error) {
        const summary = errorSummary(label.title, error);

        await appendJobSummary(summary);

        throw error;
    }
}

async function prove(
    config: EnvironmentConfig,
    outputDir: string,
    label: RunLabel
): Promise<void> {
    const environment = await createEnvironment(config, (teardown) => {
        activeTeardown = teardown;
    });

    try {
        const result = await runMigration({
            connection: environment.connection,
            outputDir,
            allowedLogCodes: values['allow-log-code'],
            expectedEntityCounts: environment.expectedEntityCounts,
            scenarios: values.scenarios ? environment.scenarios : [],
        });

        const run: RunDescription = {
            ...label,
            totalMs: elapsedSinceStart(),
        };

        const summary = jobSummary(result, run);

        printResult(result, run, outputDir);
        await appendJobSummary(summary);

        if (!result.success) {
            process.exitCode = 1;
        }

        if (values.keep) {
            log(
                `\nTarget running at ${environment.connection.targetUrl}, press Enter to remove it`
            );

            await waitForEnter();
        }
    } finally {
        await environment.teardown();
        activeTeardown = undefined;
    }
}

async function waitForEnter(): Promise<void> {
    const promptedAt = Date.now();

    for await (const _line of console) {
        // Lines typed during the run are still buffered and arrive at once.
        if (Date.now() - promptedAt > BUFFERED_INPUT_MS) {
            return;
        }
    }
}

main().catch((error) => {
    log(`Fatal: ${formatError(error)}`, LogType.Error);
    process.exitCode = 1;
});
