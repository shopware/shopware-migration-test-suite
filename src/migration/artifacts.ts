import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findFailingLogs, groupLogs } from 'src/checks/logs.ts';
import type { ScenarioResult } from 'src/checks/scenarios.ts';
import { getContainerLogs } from 'src/environment/docker.ts';
import type { StateSnapshot } from 'src/migration/runner.ts';
import type { MigrationLog } from 'src/target/api.ts';
import type { ConnectionInfo, EntityCount } from 'src/types.ts';

export interface ArtifactOptions {
    migrationOutputDir: string;
    infraOutputDir: string;
    stateHistory: StateSnapshot[];
    logs: MigrationLog[];
    entityCounts: EntityCount[];
    scenarioResults: ScenarioResult[];
    allowedLogCodes: string[];
    connection: ConnectionInfo;
}

export async function saveArtifacts(opts: ArtifactOptions): Promise<void> {
    const {
        migrationOutputDir,
        infraOutputDir,
        stateHistory,
        logs,
        entityCounts,
        scenarioResults,
        allowedLogCodes,
        connection,
    } = opts;
    const failingLogs = findFailingLogs(logs, allowedLogCodes);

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
            join(migrationOutputDir, 'failing-logs.json'),
            JSON.stringify(groupLogs(failingLogs), null, 2)
        ),
        writeFile(
            join(migrationOutputDir, 'raw-logs.txt'),
            logs.map(formatRawLog).join('\n')
        ),
        writeFile(
            join(migrationOutputDir, 'scenario-results.json'),
            JSON.stringify(scenarioResults, null, 2)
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

export function formatRawLog(log: MigrationLog): string {
    const field = log.fieldName ? `.${log.fieldName}` : '';
    const message = log.exceptionMessage ? `: ${log.exceptionMessage}` : '';
    const source = log.sourceData ? ` ${JSON.stringify(log.sourceData)}` : '';

    return `[${log.level}] ${log.code} ${log.entityName ?? '-'}${field}${message}${source}`;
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
