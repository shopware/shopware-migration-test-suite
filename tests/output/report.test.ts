import { describe, expect, test } from 'bun:test';
import { jobSummary } from 'src/output/report.ts';
import type { MigrationResult } from 'src/types.ts';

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

describe('jobSummary', () => {
    const run = {
        title: 'shopware5 5.7.14 -> 6.7-latest',
        plugin: 'SwagMigrationAssistant latest',
        totalMs: 192_000,
    };

    test('reports a passing run with its counts', () => {
        const summary = jobSummary(result(), run);

        expect(summary).toStartWith(
            '### SUCCESS shopware5 5.7.14 -> 6.7-latest\n'
        );
        expect(summary).toContain('| ✓ | product | 42 | 42 |');
    });

    test('names the reasons and lists failing logs', () => {
        const summary = jobSummary(
            result({
                success: false,
                failingLogs: 1,
                failingLogGroups: [
                    {
                        code: 'CODE',
                        count: 1,
                        entity: 'product_media',
                        level: 'warning',
                    },
                ],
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
