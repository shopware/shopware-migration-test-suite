import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type PremappingItem, TargetAdminApiClient } from 'src/target/api.ts';
import type { MigrationLog } from 'src/target/api.ts';
import { getContainerLogs } from 'src/core/docker.ts';
import { retry, sleep, log, ANSI, sectionHeader } from 'src/lib/utils.ts';
import type { ConnectionInfo, MigrationResult, GroupedLog } from 'src/types.ts';

const POLL_INTERVAL_MS = 5_000;
const POLL_MAX_ATTEMPTS = 360; // 30 minutes max

const STEP = {
    IDLE: 'idle',
    ERROR_RESOLUTION: 'error-resolution',
    WAITING_FOR_APPROVE: 'waiting-for-approve',
    ABORTING: 'aborting',
} as const;

export interface RunOptions {
    connection: ConnectionInfo;
    outputDir: string;
    allowedLogCodes?: string[];
}

interface StateSnapshot {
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
        log(sectionHeader('Migration'));
        log(`  ${ANSI.yellow}…${ANSI.reset} Processing records`);

        await client.login();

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

        await pollUntilStep(client, STEP.WAITING_FOR_APPROVE, stateHistory);

        await client.approveFinished();

        await pollUntilStep(client, STEP.IDLE, stateHistory);

        logs = await client.getLogs(runId);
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
        elapsedMs: Date.now() - startedAt,
        artifacts: {
            groupedLogs,
            rawLogsPath: join(migrationOutputDir, 'raw-logs.txt'),
            stateHistoryPath: join(migrationOutputDir, 'state-history.json'),
        },
    };
}

async function pollUntilStep(
    client: TargetAdminApiClient,
    targetStep: string,
    stateHistory: StateSnapshot[]
): Promise<void> {
    await retry(
        async () => {
            const state = await client.getMigrationState();

            const snapshot: StateSnapshot = {
                timestamp: new Date().toISOString(),
                step: state.step,
                progress: state.progress,
                total: state.total,
            };

            const last = stateHistory.at(-1);

            const isNewStep = !last || last.step !== snapshot.step;

            if (isNewStep) {
                stateHistory.push(snapshot);

                if (snapshot.step !== STEP.IDLE) {
                    const resumed =
                        snapshot.step === STEP.ERROR_RESOLUTION
                            ? ` ${ANSI.dim}(resumed)${ANSI.reset}`
                            : '';

                    log(
                        `    ${snapshot.step.padEnd(20)} ${String(snapshot.progress).padStart(3)} / ${snapshot.total}${resumed}`
                    );
                }
            }

            if (state.step === targetStep) return;

            if (state.step === STEP.ERROR_RESOLUTION) {
                await client.resumeAfterFixes();
            }

            if (state.step === STEP.ABORTING) {
                throw new Error(`Migration reached error step: ${state.step}`);
            }

            await sleep(POLL_INTERVAL_MS);

            throw new Error(`Still ${state.step}, waiting for ${targetStep}`);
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
            logs.map((l) => `[${l.level}] ${l.code} ${l.entityName}`).join('\n')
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

function countUnresolvedErrors(
    logs: MigrationLog[],
    allowedLogCodes: string[]
): number {
    const allowed = new Set(allowedLogCodes);

    return logs.filter((l) => l.level === 'error' && !allowed.has(l.code))
        .length;
}
