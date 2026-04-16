import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TargetAdminApiClient } from 'src/target/api.ts';
import type { MigrationLog, PremappingItem } from 'src/target/api.ts';
import { getContainerLogs } from 'src/core/docker.ts';
import { retry, sleep, debugLog, formatDuration } from 'src/lib/utils.ts';
import type { ConnectionInfo, MigrationResult, GroupedLog } from 'src/types.ts';

const POLL_INTERVAL_MS = 5_000;
const POLL_MAX_ATTEMPTS = 360; // 30 minutes max

export interface RunOptions {
    connection: ConnectionInfo;
    outputDir: string;
    allowedLogCodes?: string[];
}

interface StateSnapshot {
    timestamp: string;
    status: string;
    finishedCount: number;
    entityCount: number;
}

interface ArtifactOptions {
    migrationOutputDir: string;
    infraOutputDir: string;
    stateHistory: StateSnapshot[];
    logs: MigrationLog[];
    connection: ConnectionInfo;
}

export async function runMigration(
    options: RunOptions
): Promise<MigrationResult> {
    const { connection, outputDir, allowedLogCodes = [] } = options;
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

    try {
        await client.login();

        const connectionId = await client.createConnection({
            connectionName: `mts-${Date.now()}`,
            profileName: connection.sourceProfileName,
            gatewayName: connection.sourceGatewayName,
            credentials: {
                endpoint: connection.sourceUrl,
                apiUser: connection.sourceApiUsername,
                apiKey: connection.sourceApiKey,
            },
        });

        await client.checkConnection(connectionId);

        const dataSelections = await client.getDataSelections(connectionId);
        const selectionIds = dataSelections.map((s) => s.id);

        debugLog(`Data selections: ${selectionIds.join(', ')}`);

        runId = await client.startMigration(connectionId, selectionIds);

        const premapping = await client.generatePremapping(runId);
        await client.writePremapping(runId, premapping as PremappingItem[]);

        debugLog('Polling for waiting-for-approve...');
        await pollUntilStatus(
            client,
            runId,
            'waiting-for-approve',
            stateHistory
        );

        await client.finishMigration(runId);

        debugLog('Polling for finished...');
        await pollUntilStatus(client, runId, 'finished', stateHistory);

        logs = await client.getLogs(runId);

        debugLog(
            `Migration finished in ${formatDuration(Date.now() - startedAt)}`
        );
    } finally {
        await saveArtifacts({
            migrationOutputDir,
            infraOutputDir,
            stateHistory,
            logs,
            connection,
        });
    }

    const groupedLogs = groupLogs(logs);
    const unresolvedErrors = countUnresolvedErrors(logs, allowedLogCodes);

    return {
        success: unresolvedErrors === 0,
        unresolvedErrors,
        runId,
        artifacts: {
            groupedLogs,
            rawLogsPath: join(migrationOutputDir, 'raw-logs.txt'),
            stateHistoryPath: join(migrationOutputDir, 'state-history.json'),
        },
    };
}

async function pollUntilStatus(
    client: TargetAdminApiClient,
    runId: string,
    targetStatus: string,
    stateHistory: StateSnapshot[]
): Promise<void> {
    await retry(
        async () => {
            const progress = await client.getMigrationProgress(runId);

            const snapshot: StateSnapshot = {
                timestamp: new Date().toISOString(),
                status: progress.status,
                finishedCount: progress.finishedCount,
                entityCount: progress.entityCount,
            };

            const last = stateHistory.at(-1);

            if (!last || last.status !== snapshot.status) {
                stateHistory.push(snapshot);
                debugLog(
                    `Migration status: ${snapshot.status} (${snapshot.finishedCount}/${snapshot.entityCount})`
                );
            }

            if (progress.status === targetStatus) return;

            if (isErrorStatus(progress.status)) {
                throw new Error(
                    `Migration reached error state: ${progress.status}`
                );
            }

            await sleep(POLL_INTERVAL_MS);

            throw new Error(
                `Still ${progress.status}, waiting for ${targetStatus}`
            );
        },
        POLL_MAX_ATTEMPTS,
        0
    );
}

async function saveArtifacts(opts: ArtifactOptions): Promise<void> {
    const {
        migrationOutputDir,
        infraOutputDir,
        stateHistory,
        logs,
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
            logs
                .map(
                    (l) => `[${l.level}] ${l.code} ${JSON.stringify(l.params)}`
                )
                .join('\n')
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

function groupLogs(logs: MigrationLog[]): GroupedLog[] {
    const groups = new Map<string, GroupedLog>();

    for (const log of logs) {
        const key = `${log.code}|${log.entity ?? ''}|${log.level}`;
        const existing = groups.get(key);

        if (existing) {
            existing.count += 1;
        } else {
            groups.set(key, {
                code: log.code,
                count: 1,
                entity: log.entity,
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

function countUnresolvedErrors(
    logs: MigrationLog[],
    allowedLogCodes: string[]
): number {
    const allowed = new Set(allowedLogCodes);

    return logs.filter((l) => l.level === 'error' && !allowed.has(l.code))
        .length;
}

function isErrorStatus(status: string): boolean {
    return ['aborted', 'failed'].includes(status);
}
