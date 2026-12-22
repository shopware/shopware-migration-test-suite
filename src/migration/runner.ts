import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import {
    compareEntityCounts,
    countEntities,
} from 'src/checks/entity-counts.ts';
import { groupLogs } from 'src/checks/logs.ts';
import {
    checkScenarios,
    type Scenario,
    type ScenarioResult,
} from 'src/checks/scenarios.ts';
import { judge } from 'src/checks/verdict.ts';
import { formatDuration, retry, sleep } from 'src/lib/utils.ts';
import { saveArtifacts } from 'src/migration/artifacts.ts';
import { log, LogType, sectionHeader } from 'src/output/log.ts';
import {
    type MigrationLog,
    type MigrationRun,
    type PremappingItem,
    TargetAdminApiClient,
} from 'src/target/api.ts';
import type {
    ConnectionInfo,
    EntityCount,
    MigrationResult,
} from 'src/types.ts';

const POLL_INTERVAL_MS = 1_000;
const RUN_TIMEOUT_MS = 30 * 60_000;
const CONNECTION_NAME = 'mts';

const STEP = {
    ERROR_RESOLUTION: 'error-resolution',
    WAITING_FOR_APPROVE: 'waiting-for-approve',
    FINISHED: 'finished',
    ABORTED: 'aborted',
} as const;

export type RunClient = Pick<
    TargetAdminApiClient,
    'getRun' | 'approveFinished' | 'resumeAfterFixes'
>;

export interface RunOptions {
    connection: ConnectionInfo;
    outputDir: string;
    allowedLogCodes?: string[];
    expectedEntityCounts?: Record<string, number>;
    scenarios?: Scenario[];
}

export interface StateSnapshot {
    timestamp: string;
    step: string;
    progress: number;
    total: number;
}

export async function runMigration(
    options: RunOptions
): Promise<MigrationResult> {
    const {
        connection,
        outputDir,
        allowedLogCodes = [],
        expectedEntityCounts = {},
        scenarios = [],
    } = options;
    const startedAt = Date.now();

    const client = new TargetAdminApiClient(
        connection.targetUrl,
        connection.targetAdminUser,
        connection.targetAdminPassword
    );

    const migrationOutputDir = join(outputDir, 'migration');
    const infraOutputDir = join(outputDir, 'infrastructure');

    await mkdir(migrationOutputDir, { recursive: true });
    await mkdir(infraOutputDir, { recursive: true });

    const stateHistory: StateSnapshot[] = [];

    let runId = '';
    let logs: MigrationLog[] = [];
    let entityCounts: EntityCount[] = [];
    let scenarioResults: ScenarioResult[] = [];

    try {
        log(sectionHeader('Migration'));

        await client.login();

        const entities = Object.keys(expectedEntityCounts);
        const countsBefore = await countEntities(client, entities);

        const connectionId = await client.createConnection({
            connectionName: CONNECTION_NAME,
            profileName: connection.sourceProfileName,
            gatewayName: connection.sourceGatewayName,
            credentials: {
                endpoint: connection.sourceInternalUrl,
                apiUser: connection.sourceApiUsername,
                apiKey: connection.sourceApiKey,
            },
        });

        await client.checkConnection(connectionId);

        const dataSelections = await client.getDataSelections(connectionId);
        const selectionIds = dataSelections.map((s) => s.id);

        const premapping = await client.generatePremapping(selectionIds);
        await client.writePremapping(autoResolvePremapping(premapping));

        await client.startMigration(selectionIds);

        runId = await retry(
            async () => {
                const id = await client.getLatestRunId();

                if (!id) {
                    throw new Error('Run not yet persisted');
                }

                return id;
            },
            10,
            1_000
        );

        await waitForFinishedRun(client, runId, stateHistory);

        logs = await client.getLogs(runId);

        const countsAfter = await countEntities(client, entities);

        entityCounts = compareEntityCounts(
            expectedEntityCounts,
            countsBefore,
            countsAfter
        );

        scenarioResults = await checkScenarios(client, scenarios);
    } catch (error) {
        if (runId) {
            logs = await client.getLogs(runId).catch(() => logs);
        }

        throw error;
    } finally {
        await saveArtifacts({
            migrationOutputDir,
            infraOutputDir,
            stateHistory,
            logs,
            entityCounts,
            scenarioResults,
            allowedLogCodes,
            connection,
        });
    }

    const groupedLogs = groupLogs(logs);
    const verdict = judge(logs, allowedLogCodes, entityCounts, scenarioResults);

    return {
        ...verdict,
        entityCounts,
        scenarioResults,
        runId,
        elapsedMs: Date.now() - startedAt,
        artifacts: {
            groupedLogs,
            rawLogsPath: join(migrationOutputDir, 'raw-logs.txt'),
            stateHistoryPath: join(migrationOutputDir, 'state-history.json'),
            entityCountsPath: join(migrationOutputDir, 'entity-counts.json'),
        },
    };
}

export async function waitForFinishedRun(
    client: RunClient,
    runId: string,
    stateHistory: StateSnapshot[],
    pollIntervalMs = POLL_INTERVAL_MS
): Promise<void> {
    const deadline = Date.now() + RUN_TIMEOUT_MS;

    while (Date.now() < deadline) {
        const run = await client.getRun(runId);

        recordStep(stateHistory, run);

        if (run.step === STEP.FINISHED) {
            return;
        }
        if (run.step === STEP.ABORTED) {
            throw new Error(`Migration run ${runId} was aborted`);
        }
        if (run.step === STEP.WAITING_FOR_APPROVE) {
            await client.approveFinished();
        }
        if (run.step === STEP.ERROR_RESOLUTION) {
            await client.resumeAfterFixes();
        }

        await sleep(pollIntervalMs);
    }

    throw new Error(
        `Migration run ${runId} did not finish within ${formatDuration(RUN_TIMEOUT_MS)}`
    );
}

function recordStep(stateHistory: StateSnapshot[], run: MigrationRun): void {
    if (stateHistory.at(-1)?.step === run.step) {
        return;
    }

    const snapshot: StateSnapshot = {
        timestamp: new Date().toISOString(),
        step: run.step,
        progress: run.progress?.progress ?? 0,
        total: run.progress?.total ?? 0,
    };

    stateHistory.push(snapshot);

    const endedStep = stepDurations(stateHistory).at(-1);

    if (endedStep) {
        log(endedStep.step, LogType.Done, endedStep.durationMs);
    }
}

function stepDurations(
    stateHistory: StateSnapshot[]
): Array<{ step: string; durationMs: number }> {
    return stateHistory.slice(1).map((next, index) => {
        const previous = stateHistory[index];

        return {
            step: previous.step,
            durationMs:
                Date.parse(next.timestamp) - Date.parse(previous.timestamp),
        };
    });
}

export function autoResolvePremapping(
    premapping: PremappingItem[]
): PremappingItem[] {
    return premapping.map((group) => {
        const firstChoice = group.choices[0];

        const resolved = group.mapping
            .map((entry) => {
                if (entry.destinationUuid) return entry;

                if (firstChoice) {
                    return { ...entry, destinationUuid: firstChoice.uuid };
                }

                return null;
            })
            .filter(
                (entry): entry is NonNullable<typeof entry> => entry !== null
            );

        return { ...group, mapping: resolved };
    });
}
