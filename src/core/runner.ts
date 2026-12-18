import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type PremappingItem, TargetAdminApiClient } from 'src/target/api.ts';
import type { MigrationLog, MigrationRun } from 'src/target/api.ts';
import { getContainerLogs } from 'src/core/docker.ts';
import {
    formatDuration,
    retry,
    sleep,
    log,
    logDone,
    sectionHeader,
} from 'src/lib/utils.ts';
import type {
    ConnectionInfo,
    EntityCount,
    GroupedLog,
    MigrationResult,
} from 'src/types.ts';

const POLL_INTERVAL_MS = 1_000;
const FAILING_LOG_LEVELS = new Set(['error', 'warning']);
const RUN_TIMEOUT_MS = 30 * 60_000;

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
}

export interface StateSnapshot {
    timestamp: string;
    step: string;
    progress: number;
    total: number;
}

interface ArtifactOptions {
    migrationOutputDir: string;
    infraOutputDir: string;
    stateHistory: StateSnapshot[];
    logs: MigrationLog[];
    entityCounts: EntityCount[];
    connection: ConnectionInfo;
}

export async function runMigration(
    options: RunOptions
): Promise<MigrationResult> {
    const {
        connection,
        outputDir,
        allowedLogCodes = [],
        expectedEntityCounts = {},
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

    try {
        log(sectionHeader('Migration'));

        await client.login();

        const entities = Object.keys(expectedEntityCounts);
        const countsBefore = await countEntities(client, entities);

        const connectionId = await client.createConnection({
            connectionName: `mts-${Date.now()}`,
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
            connection,
        });
    }

    const groupedLogs = groupLogs(logs);
    const failingLogs = findFailingLogs(logs, allowedLogCodes);
    const countsMatch = entityCounts.every(
        (count) => count.migrated === count.expected
    );

    return {
        success: failingLogs.length === 0 && countsMatch,
        failingLogs: failingLogs.length,
        failingLogGroups: groupLogs(failingLogs),
        entityCounts,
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
        logDone(endedStep.step, endedStep.durationMs);
    }
}

export function stepDurations(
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

async function saveArtifacts(opts: ArtifactOptions): Promise<void> {
    const {
        migrationOutputDir,
        infraOutputDir,
        stateHistory,
        logs,
        entityCounts,
        connection,
    } = opts;

    await Promise.allSettled([
        writeFile(
            join(migrationOutputDir, 'state-history.json'),
            JSON.stringify(stateHistory, null, 2)
        ),
        writeFile(
            join(migrationOutputDir, 'grouped-logs.json'),
            JSON.stringify(groupLogs(logs), null, 2)
        ),
        writeFile(
            join(migrationOutputDir, 'raw-logs.txt'),
            logs.map(formatRawLog).join('\n')
        ),
        writeFile(
            join(migrationOutputDir, 'entity-counts.json'),
            JSON.stringify(entityCounts, null, 2)
        ),
        saveContainerLog(
            infraOutputDir,
            'source.log',
            connection.sourceContainerName
        ),
        saveContainerLog(
            infraOutputDir,
            'target.log',
            connection.targetContainerName
        ),
    ]);
}

async function countEntities(
    client: TargetAdminApiClient,
    entities: string[]
): Promise<Record<string, number>> {
    const counts = await Promise.all(
        entities.map(
            async (entity) =>
                [entity, await client.countEntities(entity)] as const
        )
    );

    return Object.fromEntries(counts);
}

export function compareEntityCounts(
    expected: Record<string, number>,
    before: Record<string, number>,
    after: Record<string, number>
): EntityCount[] {
    return Object.entries(expected).map(([entity, expectedCount]) => ({
        entity,
        expected: expectedCount,
        migrated: (after[entity] ?? 0) - (before[entity] ?? 0),
    }));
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

export function formatRawLog(log: MigrationLog): string {
    const field = log.fieldName ? `.${log.fieldName}` : '';
    const message = log.exceptionMessage ? `: ${log.exceptionMessage}` : '';
    const source = log.sourceData ? ` ${JSON.stringify(log.sourceData)}` : '';

    return `[${log.level}] ${log.code} ${log.entityName ?? '-'}${field}${message}${source}`;
}

export function groupLogs(logs: MigrationLog[]): GroupedLog[] {
    const groups = new Map<string, GroupedLog>();

    for (const log of logs) {
        const key = `${log.code}|${log.entityName ?? ''}|${log.level}`;
        const existing = groups.get(key);

        if (existing) {
            existing.count += 1;
        } else {
            groups.set(key, {
                code: log.code,
                count: 1,
                entity: log.entityName,
                level: log.level,
            });
        }
    }

    return [...groups.values()].sort((a, b) => b.count - a.count);
}

async function saveContainerLog(
    dir: string,
    filename: string,
    containerName: string
): Promise<void> {
    const log = await getContainerLogs(containerName).catch(
        (e) => `Error collecting logs: ${e}`
    );

    await writeFile(join(dir, filename), log);
}

export function findFailingLogs(
    logs: MigrationLog[],
    allowedLogCodes: string[]
): MigrationLog[] {
    const allowed = new Set(allowedLogCodes);

    return logs.filter(
        (l) => FAILING_LOG_LEVELS.has(l.level) && !allowed.has(l.code)
    );
}
