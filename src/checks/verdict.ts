import { countMatches } from 'src/checks/entity-counts.ts';
import { findFailingLogs, groupLogs } from 'src/checks/logs.ts';
import type { MigrationLog } from 'src/target/api.ts';
import type { EntityCount, MigrationResult } from 'src/types.ts';

export type Verdict = Pick<
    MigrationResult,
    'success' | 'failingLogs' | 'failingLogGroups'
>;

export function judge(
    logs: MigrationLog[],
    allowedLogCodes: string[],
    entityCounts: EntityCount[]
): Verdict {
    const failingLogs = findFailingLogs(logs, allowedLogCodes);
    const countsMatch = entityCounts.every(countMatches);

    return {
        success: failingLogs.length === 0 && countsMatch,
        failingLogs: failingLogs.length,
        failingLogGroups: groupLogs(failingLogs),
    };
}
