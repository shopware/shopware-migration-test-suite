import { appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { countMatches } from 'src/checks/entity-counts.ts';
import type { Mismatch } from 'src/checks/match.ts';
import type { ScenarioResult } from 'src/checks/scenarios.ts';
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
const MISMATCH_LIMIT = 10;
const VALUE_LIMIT = 80;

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

    if (result.scenarioResults.length > 0) {
        const scenarios = scenarioLines(result.scenarioResults);

        log(sectionHeader('Scenarios'));
        printLines(scenarios);
    }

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

export function scenarioLines(results: ScenarioResult[]): string[] {
    return results.flatMap((result) => [
        `  ${marker(result.mismatches.length === 0)} ${result.name}`,
        ...mismatchLines(result.mismatches),
    ]);
}

function mismatchLines(mismatches: Mismatch[]): string[] {
    const shown = mismatches.slice(0, MISMATCH_LIMIT);
    const hidden = mismatches.length - shown.length;
    const lines = shown.map((mismatch) => `      ${formatMismatch(mismatch)}`);

    if (hidden === 0) {
        return lines;
    }

    return [...lines, `      … ${hidden} more in scenario-results.json`];
}

function formatMismatch(mismatch: Mismatch): string {
    return `${mismatch.path}: expected ${formatValue(mismatch.expected)}, got ${formatValue(mismatch.actual)}`;
}

function formatValue(value: unknown): string {
    const text = JSON.stringify(value) ?? String(value);

    if (text.length <= VALUE_LIMIT) {
        return text;
    }

    return `${text.slice(0, VALUE_LIMIT)}…`;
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
        ...scenarioTable(result.scenarioResults),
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

    const scenarioMismatches = result.scenarioResults.flatMap(
        (scenario) => scenario.mismatches
    ).length;

    if (scenarioMismatches > 0) {
        reasons.push(
            quantity(
                scenarioMismatches,
                'scenario mismatch',
                'scenario mismatches'
            )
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

function scenarioTable(results: ScenarioResult[]): string[] {
    if (results.length === 0) {
        return [];
    }

    return [
        '',
        '| | Scenario | Mismatches |',
        '|---|---|---|',
        ...results.map(scenarioRow),
    ];
}

function scenarioRow(result: ScenarioResult): string {
    const mark = result.mismatches.length === 0 ? '✓' : '✗';
    const mismatches = result.mismatches
        .map((mismatch) => `\`${formatMismatch(mismatch)}\``)
        .join('<br>');

    return `| ${mark} | ${result.name} | ${mismatches || '-'} |`;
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
