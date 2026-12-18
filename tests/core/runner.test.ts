import { describe, expect, test } from 'bun:test';
import {
    autoResolvePremapping,
    compareEntityCounts,
    countFailingLogs,
    formatRawLog,
    groupLogs,
    type RunClient,
    type StateSnapshot,
    waitForFinishedRun,
} from 'src/core/runner.ts';
import type {
    MigrationLog,
    MigrationRun,
    PremappingItem,
} from 'src/target/api.ts';

describe('autoResolvePremapping', () => {
    const choices = [
        { uuid: 'first', description: 'First' },
        { uuid: 'second', description: 'Second' },
    ];

    test('keeps an existing destination', () => {
        const premapping: PremappingItem[] = [
            {
                entity: 'payment_method',
                mapping: [
                    {
                        sourceId: '1',
                        description: 'Invoice',
                        destinationUuid: 'second',
                    },
                ],
                choices,
            },
        ];

        const [group] = autoResolvePremapping(premapping);

        expect(group?.mapping[0]?.destinationUuid).toBe('second');
    });

    test('fills an empty destination with the first choice', () => {
        const premapping: PremappingItem[] = [
            {
                entity: 'payment_method',
                mapping: [
                    {
                        sourceId: '1',
                        description: 'Invoice',
                        destinationUuid: '',
                    },
                ],
                choices,
            },
        ];

        const [group] = autoResolvePremapping(premapping);

        expect(group?.mapping[0]?.destinationUuid).toBe('first');
    });

    test('drops an unmapped entry without choices', () => {
        const premapping: PremappingItem[] = [
            {
                entity: 'order_state',
                mapping: [
                    {
                        sourceId: '1',
                        description: 'Open',
                        destinationUuid: '',
                    },
                ],
                choices: [],
            },
        ];

        const [group] = autoResolvePremapping(premapping);

        expect(group?.mapping).toHaveLength(0);
    });
});

function migrationLog(
    code: string,
    entityName: string | null,
    level: string
): MigrationLog {
    return {
        id: crypto.randomUUID(),
        runId: 'run',
        code,
        entityName,
        level,
        fieldName: null,
        sourceData: null,
        exceptionMessage: null,
    };
}

describe('groupLogs', () => {
    test('groups by code, entity and level, most frequent first', () => {
        const logs = [
            migrationLog('A', 'product', 'error'),
            migrationLog('B', 'customer', 'warning'),
            migrationLog('B', 'customer', 'warning'),
            migrationLog('A', 'product', 'warning'),
        ];

        expect(groupLogs(logs)).toEqual([
            { code: 'B', count: 2, entity: 'customer', level: 'warning' },
            { code: 'A', count: 1, entity: 'product', level: 'error' },
            { code: 'A', count: 1, entity: 'product', level: 'warning' },
        ]);
    });
});

describe('countFailingLogs', () => {
    test('counts errors and warnings, not info', () => {
        const logs = [
            migrationLog('A', 'product', 'error'),
            migrationLog('B', 'product_media', 'warning'),
            migrationLog('C', 'seo_url', 'info'),
        ];

        expect(countFailingLogs(logs, [])).toBe(2);
    });

    test('skips allowed codes on every level', () => {
        const logs = [
            migrationLog('A', 'product', 'error'),
            migrationLog('B', 'product_media', 'warning'),
            migrationLog('B', 'product_media', 'warning'),
        ];

        expect(countFailingLogs(logs, ['B'])).toBe(1);
        expect(countFailingLogs(logs, ['A', 'B'])).toBe(0);
    });
});

describe('formatRawLog', () => {
    test('appends the exception message', () => {
        expect(
            formatRawLog({
                id: '1',
                runId: 'run',
                level: 'error',
                code: 'SWAG_MIGRATION_RUN_EXCEPTION',
                entityName: 'media',
                fieldName: null,
                sourceData: null,
                exceptionMessage: 'Provided file is invalid',
            })
        ).toBe(
            '[error] SWAG_MIGRATION_RUN_EXCEPTION media: Provided file is invalid'
        );
    });

    test('marks a missing entity', () => {
        expect(
            formatRawLog({
                id: '1',
                runId: 'run',
                level: 'info',
                code: 'A',
                entityName: null,
                fieldName: null,
                sourceData: null,
                exceptionMessage: null,
            })
        ).toBe('[info] A -');
    });

    test('appends the field and the source data', () => {
        expect(
            formatRawLog({
                id: '1',
                runId: 'run',
                level: 'warning',
                code: 'SWAG_MIGRATION_CONVERT_CHILD_ENTITY_FAILED',
                entityName: 'product_media',
                fieldName: 'mediaId',
                sourceData: { id: '7', media: null },
                exceptionMessage: null,
            })
        ).toBe(
            '[warning] SWAG_MIGRATION_CONVERT_CHILD_ENTITY_FAILED product_media.mediaId {"id":"7","media":null}'
        );
    });
});

describe('waitForFinishedRun', () => {
    function runClient(steps: string[]) {
        const calls: string[] = [];
        let index = 0;

        const client: RunClient = {
            async getRun(runId: string): Promise<MigrationRun> {
                const step = steps[Math.min(index, steps.length - 1)] ?? '';

                index += 1;

                return { id: runId, step, progress: null };
            },
            async approveFinished() {
                calls.push('approve');
            },
            async resumeAfterFixes() {
                calls.push('resume');
            },
        };

        return { client, calls };
    }

    test('resumes, approves and returns once the run is finished', async () => {
        const { client, calls } = runClient([
            'fetching',
            'error-resolution',
            'writing',
            'waiting-for-approve',
            'finished',
        ]);
        const stateHistory: StateSnapshot[] = [];

        await waitForFinishedRun(client, 'run', stateHistory, 0);

        expect(calls).toEqual(['resume', 'approve']);
        expect(stateHistory.map((snapshot) => snapshot.step)).toEqual([
            'fetching',
            'error-resolution',
            'writing',
            'waiting-for-approve',
            'finished',
        ]);
    });

    test('fails as soon as the run is aborted', async () => {
        const { client } = runClient(['fetching', 'aborting', 'aborted']);

        await expect(waitForFinishedRun(client, 'run', [], 0)).rejects.toThrow(
            'Migration run run was aborted'
        );
    });
});

describe('compareEntityCounts', () => {
    test('compares the migrated difference with the expected count', () => {
        expect(
            compareEntityCounts(
                { product: 42, media: 25 },
                { product: 16, media: 12 },
                { product: 58, media: 36 }
            )
        ).toEqual([
            { entity: 'product', expected: 42, migrated: 42 },
            { entity: 'media', expected: 25, migrated: 24 },
        ]);
    });

    test('treats a missing count as zero', () => {
        expect(compareEntityCounts({ order: 0 }, {}, {})).toEqual([
            { entity: 'order', expected: 0, migrated: 0 },
        ]);
    });
});
