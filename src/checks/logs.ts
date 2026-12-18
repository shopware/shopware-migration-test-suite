import type { MigrationLog } from 'src/target/api.ts';
import type { GroupedLog } from 'src/types.ts';

const FAILING_LOG_LEVELS = new Set(['error', 'warning']);

export function findFailingLogs(
    logs: MigrationLog[],
    allowedLogCodes: string[]
): MigrationLog[] {
    const allowed = new Set(allowedLogCodes);

    return logs.filter(
        (l) => FAILING_LOG_LEVELS.has(l.level) && !allowed.has(l.code)
    );
}

export function groupLogs(logs: MigrationLog[]): GroupedLog[] {
    const groups = new Map<string, GroupedLog>();

    for (const log of logs) {
        const key = `${log.code}|${log.entityName ?? ''}|${log.level}`;
        const existing = groups.get(key);

        if (existing) {
            existing.count += 1;

            continue;
        }

        groups.set(key, {
            code: log.code,
            count: 1,
            entity: log.entityName,
            level: log.level,
        });
    }

    return [...groups.values()].sort((a, b) => b.count - a.count);
}
