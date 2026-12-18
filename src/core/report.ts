import { formatDuration, formatTable, marker } from 'src/lib/utils.ts';
import type { EntityCount, GroupedLog, MigrationResult } from 'src/types.ts';

const FAILING_LOG_LIMIT = 10;

export interface RunDescription {
    title: string;
    plugin: string;
    totalMs: number;
}

export function entityCountLines(counts: EntityCount[]): string[] {
    const rows = counts.map((count) => [
        count.entity,
        String(count.migrated),
        `/ ${count.expected}`,
    ]);

    return formatTable(rows, [1]).map((line, index) => {
        const count = counts[index];

        return `  ${marker(count.migrated === count.expected)} ${line}`;
    });
}

export function failingLogLines(groups: GroupedLog[]): string[] {
    const shown = groups.slice(0, FAILING_LOG_LIMIT);
    const hidden = groups.length - shown.length;
    const rows = shown.map((group) => [
        group.level,
        group.code,
        group.entity ?? '-',
        String(group.count),
    ]);
    const lines = formatTable(rows, [3]).map(
        (line) => `  ${marker(false)} ${line}`
    );

    if (hidden === 0) {
        return lines;
    }

    return [...lines, `  … ${hidden} more in grouped-logs.json`];
}

export function failureReasons(result: MigrationResult): string[] {
    const mismatches = result.entityCounts.filter(
        (count) => count.migrated !== count.expected
    ).length;

    const reasons = [
        result.failingLogs > 0
            ? `${result.failingLogs} failing ${result.failingLogs === 1 ? 'log' : 'logs'}`
            : '',
        mismatches > 0
            ? `${mismatches} count ${mismatches === 1 ? 'mismatch' : 'mismatches'}`
            : '',
    ];

    return reasons.filter((reason) => reason !== '');
}

export function jobSummary(
    result: MigrationResult,
    run: RunDescription
): string {
    const status = result.success ? 'SUCCESS' : 'FAILURE';
    const reasons = failureReasons(result).join(', ');
    const heading = reasons
        ? `### ${status} ${run.title}: ${reasons}`
        : `### ${status} ${run.title}`;
    const timing = `${run.plugin}, migration ${formatDuration(result.elapsedMs)}, total ${formatDuration(run.totalMs)}`;

    return [
        heading,
        '',
        timing,
        '',
        '| | Entity | Migrated | Expected |',
        '|---|---|--:|--:|',
        ...result.entityCounts.map(
            (count) =>
                `| ${count.migrated === count.expected ? '✓' : '✗'} | ${count.entity} | ${count.migrated} | ${count.expected} |`
        ),
        ...failingLogTable(result.failingLogGroups),
        '',
    ].join('\n');
}

function failingLogTable(groups: GroupedLog[]): string[] {
    if (groups.length === 0) {
        return [];
    }

    return [
        '',
        '| Level | Code | Entity | Count |',
        '|---|---|---|--:|',
        ...groups.map(
            (group) =>
                `| ${group.level} | ${group.code} | ${group.entity ?? '-'} | ${group.count} |`
        ),
    ];
}
