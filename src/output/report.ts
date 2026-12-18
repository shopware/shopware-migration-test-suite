import { appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { countMatches } from 'src/checks/entity-counts.ts';
import { formatDuration } from 'src/lib/utils.ts';
import {
    ANSI,
    formatTable,
    log,
    marker,
    sectionHeader,
} from 'src/output/log.ts';
import type { EntityCount, GroupedLog, MigrationResult } from 'src/types.ts';

const FAILING_LOG_LIMIT = 10;

export interface RunDescription {
    title: string;
    plugin: string;
    totalMs: number;
}

export function printResult(
    result: MigrationResult,
    run: RunDescription,
    outputDir: string
): void {
    const countLines = entityCountLines(result.entityCounts);

    log(sectionHeader('Entity counts'));
    printLines(countLines);

    if (result.failingLogGroups.length > 0) {
        const failingLines = failingLogLines(result.failingLogGroups);

        log(sectionHeader('Failing logs'));
        printLines(failingLines);
    }

    const statusColor = result.success ? ANSI.green : ANSI.red;
    const verdict = `  ${statusColor}${ANSI.bold}${status(result)}${ANSI.reset}  ${failureReasons(result)}`;

    log(sectionHeader('Result'));
    log(verdict.trimEnd());
    log(`  ${timing(result, run)}`);
    log(`  Plugin run ${result.runId}`);
    log(`  Output ${resolve(outputDir)}`);
}

function printLines(lines: string[]): void {
    for (const line of lines) {
        log(line);
    }
}

export async function appendJobSummary(markdown: string): Promise<void> {
    const summaryPath = process.env.GITHUB_STEP_SUMMARY;

    if (!summaryPath) {
        return;
    }

    await appendFile(summaryPath, markdown);
}

export function entityCountLines(counts: EntityCount[]): string[] {
    const rows = counts.map((count) => [
        count.entity,
        String(count.migrated),
        `/ ${count.expected}`,
    ]);
    const lines = formatTable(rows, [1]);

    return lines.map(
        (line, index) => `  ${marker(countMatches(counts[index]))} ${line}`
    );
}

export function failingLogLines(groups: GroupedLog[]): string[] {
    const shown = groups.slice(0, FAILING_LOG_LIMIT);
    const hidden = groups.length - shown.length;
    const rows = shown.map((group) => [
        group.level,
        group.code,
        entityLabel(group),
        String(group.count),
    ]);
    const lines = formatTable(rows, [3]).map(
        (line) => `  ${marker(false)} ${line}`
    );

    if (hidden === 0) {
        return lines;
    }

    return [...lines, `  … ${hidden} more in failing-logs.json`];
}

export function jobSummary(
    result: MigrationResult,
    run: RunDescription
): string {
    const reasons = failureReasons(result);
    const heading = `### ${status(result)} ${run.title}`;

    return [
        reasons ? `${heading}: ${reasons}` : heading,
        '',
        `${timing(result, run)} with ${run.plugin}`,
        '',
        '| | Entity | Migrated | Expected |',
        '|---|---|--:|--:|',
        ...result.entityCounts.map(entityCountRow),
        ...failingLogTable(result.failingLogGroups),
        '',
    ].join('\n');
}

export function errorSummary(title: string, error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);

    return [
        `### FAILURE ${title}`,
        '',
        '```',
        message.trimEnd(),
        '```',
        '',
    ].join('\n');
}

function failureReasons(result: MigrationResult): string {
    const mismatches = result.entityCounts.filter(
        (count) => !countMatches(count)
    ).length;
    const reasons: string[] = [];

    if (result.failingLogs > 0) {
        reasons.push(
            quantity(result.failingLogs, 'failing log', 'failing logs')
        );
    }

    if (mismatches > 0) {
        reasons.push(
            quantity(mismatches, 'count mismatch', 'count mismatches')
        );
    }

    return reasons.join(', ');
}

function quantity(count: number, singular: string, plural: string): string {
    const word = count === 1 ? singular : plural;

    return `${count} ${word}`;
}

function status(result: MigrationResult): string {
    return result.success ? 'SUCCESS' : 'FAILURE';
}

function timing(result: MigrationResult, run: RunDescription): string {
    return `Migration ${formatDuration(result.elapsedMs)}, total ${formatDuration(run.totalMs)}`;
}

function entityLabel(group: GroupedLog): string {
    return group.entity ?? '-';
}

function entityCountRow(count: EntityCount): string {
    const mark = countMatches(count) ? '✓' : '✗';

    return `| ${mark} | ${count.entity} | ${count.migrated} | ${count.expected} |`;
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
                `| ${group.level} | ${group.code} | ${entityLabel(group)} | ${group.count} |`
        ),
    ];
}
