import { describe, expect, test } from 'bun:test';
import {
    entityCountLines,
    errorSummary,
    failingLogLines,
    jobSummary,
} from 'src/output/report.ts';
import type { GroupedLog, MigrationResult } from 'src/types.ts';

function plain(lines: string[]): string[] {
    return lines.map((line) => Bun.stripANSI(line));
}

function group(code: string, count = 1): GroupedLog {
    return { code, count, entity: 'product_media', level: 'warning' };
}

function result(overrides: Partial<MigrationResult> = {}): MigrationResult {
    return {
        success: true,
        failingLogs: 0,
        failingLogGroups: [],
        entityCounts: [{ entity: 'product', expected: 42, migrated: 42 }],
        runId: 'run',
        elapsedMs: 35_000,
        artifacts: {
            groupedLogs: [],
            rawLogsPath: '',
            stateHistoryPath: '',
            entityCountsPath: '',
        },
        ...overrides,
    };
}

describe('entityCountLines', () => {
    test('marks mismatches and keeps the numbers aligned', () => {
        const lines = entityCountLines([
            { entity: 'product_media', expected: 41, migrated: 40 },
            { entity: 'newsletter_recipient', expected: 1, migrated: 1 },
        ]);

        expect(plain(lines)).toEqual([
            '  ✗ product_media         40  / 41',
            '  ✓ newsletter_recipient   1  / 1',
        ]);
    });
});

describe('failingLogLines', () => {
    test('lists level, code, entity and count', () => {
        expect(plain(failingLogLines([group('CODE', 3)]))).toEqual([
            '  ✗ warning  CODE  product_media  3',
        ]);
    });

    test('shows at most ten groups and points to the rest', () => {
        const groups = Array.from({ length: 12 }, (_, index) =>
            group(`CODE_${index}`)
        );

        const lines = failingLogLines(groups);

        expect(lines).toHaveLength(11);
        expect(lines.at(-1)).toBe('  … 2 more in failing-logs.json');
    });
});

describe('jobSummary', () => {
    const run = {
        title: 'shopware5 5.7.14 -> 6.7-latest',
        plugin: 'SwagMigrationAssistant latest',
        totalMs: 192_000,
    };

    test('reports a passing run with its counts', () => {
        expect(jobSummary(result(), run)).toBe(
            [
                '### SUCCESS shopware5 5.7.14 -> 6.7-latest',
                '',
                'Migration 35s, total 3m 12s with SwagMigrationAssistant latest',
                '',
                '| | Entity | Migrated | Expected |',
                '|---|---|--:|--:|',
                '| ✓ | product | 42 | 42 |',
                '',
            ].join('\n')
        );
    });

    test('names the reasons and lists failing logs', () => {
        const summary = jobSummary(
            result({
                success: false,
                failingLogs: 1,
                failingLogGroups: [group('CODE')],
                entityCounts: [
                    { entity: 'product', expected: 42, migrated: 41 },
                ],
            }),
            run
        );

        expect(summary).toContain(
            '### FAILURE shopware5 5.7.14 -> 6.7-latest: 1 failing log, 1 count mismatch'
        );
        expect(summary).toContain('| ✗ | product | 41 | 42 |');
        expect(summary).toContain('| warning | CODE | product_media | 1 |');
    });
});

describe('errorSummary', () => {
    test('reports the error message of a run that did not finish', () => {
        expect(
            errorSummary(
                'shopware5 5.7.14 -> 6.7-latest',
                new Error('Migration run 01a2 was aborted')
            )
        ).toBe(
            [
                '### FAILURE shopware5 5.7.14 -> 6.7-latest',
                '',
                '```',
                'Migration run 01a2 was aborted',
                '```',
                '',
            ].join('\n')
        );
    });
});
