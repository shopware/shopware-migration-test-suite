import { describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    autoResolvePremapping,
    compareEntityCounts,
    findFailingLogs,
    stepDurations,
    formatRawLog,
    groupLogs,
    runMigration,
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
    level: string,
    overrides: Partial<MigrationLog> = {}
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
        ...overrides,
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

describe('findFailingLogs', () => {
    test('counts errors and warnings, not info', () => {
        const logs = [
            migrationLog('A', 'product', 'error'),
            migrationLog('B', 'product_media', 'warning'),
            migrationLog('C', 'seo_url', 'info'),
        ];

        expect(findFailingLogs(logs, [])).toHaveLength(2);
    });

    test('skips allowed codes on every level', () => {
        const logs = [
            migrationLog('A', 'product', 'error'),
            migrationLog('B', 'product_media', 'warning'),
            migrationLog('B', 'product_media', 'warning'),
        ];

        expect(findFailingLogs(logs, ['B'])).toHaveLength(1);
        expect(findFailingLogs(logs, ['A', 'B'])).toHaveLength(0);
    });
});

describe('formatRawLog', () => {
    test('appends the exception message', () => {
        expect(
            formatRawLog(
                migrationLog('SWAG_MIGRATION_RUN_EXCEPTION', 'media', 'error', {
                    exceptionMessage: 'Provided file is invalid',
                })
            )
        ).toBe(
            '[error] SWAG_MIGRATION_RUN_EXCEPTION media: Provided file is invalid'
        );
    });

    test('marks a missing entity', () => {
        expect(formatRawLog(migrationLog('A', null, 'info'))).toBe(
            '[info] A -'
        );
    });

    test('appends the field and the source data', () => {
        expect(
            formatRawLog(
                migrationLog(
                    'SWAG_MIGRATION_CONVERT_CHILD_ENTITY_FAILED',
                    'product_media',
                    'warning',
                    {
                        fieldName: 'mediaId',
                        sourceData: { id: '7', media: null },
                    }
                )
            )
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

describe('runMigration', () => {
    function fakeTarget(request: Request): Response {
        switch (new URL(request.url).pathname) {
            case '/api/oauth/token':
                return Response.json({ access_token: 'token' });
            case '/api/search/product':
                return Response.json({ total: 0 });
            case '/api/search/swag-migration-general-setting':
                return Response.json({ data: [{ id: 'setting' }] });
            case '/api/_action/migration/data-selection':
            case '/api/_action/migration/generate-premapping':
                return Response.json([]);
            case '/api/search/swag-migration-run':
                return Response.json({ data: [{ id: 'run' }] });
            case '/api/swag-migration-run/run':
                return Response.json({
                    data: {
                        id: 'run',
                        step: 'error-resolution',
                        progress: null,
                    },
                });
            case '/api/_action/migration/resume-after-fixes':
                return new Response('unresolved errors', { status: 409 });
            case '/api/search/swag-migration-logging':
                return Response.json({
                    data: [migrationLog('A', 'product', 'error')],
                });
            default:
                return new Response(null, { status: 204 });
        }
    }

    test('saves the logs when the run fails', async () => {
        const server = Bun.serve({ port: 0, fetch: fakeTarget });
        const outputDir = await mkdtemp(join(tmpdir(), 'mts-test-'));

        try {
            await expect(
                runMigration({
                    connection: {
                        sourceInternalUrl: 'http://source',
                        targetUrl: `http://localhost:${server.port}`,
                        targetAdminUser: 'admin',
                        targetAdminPassword: 'shopware',
                        sourceContainerName: 'mts-test-missing-source',
                        targetContainerName: 'mts-test-missing-target',
                        sourceProfileName: 'shopware57',
                        sourceGatewayName: 'api',
                        sourceApiKey: 'key',
                        sourceApiUsername: 'user',
                    },
                    outputDir,
                    expectedEntityCounts: { product: 1 },
                })
            ).rejects.toThrow('resume-after-fixes → 409');

            const rawLogs = await readFile(
                join(outputDir, 'migration', 'raw-logs.txt'),
                'utf8'
            );

            expect(rawLogs).toBe('[error] A product');
        } finally {
            server.stop();
            await rm(outputDir, { recursive: true, force: true });
        }
    });
});

describe('stepDurations', () => {
    test('measures each step until the next one starts', () => {
        const history = [
            {
                timestamp: '2026-12-18T10:00:00.000Z',
                step: 'fetching',
                progress: 0,
                total: 0,
            },
            {
                timestamp: '2026-12-18T10:00:06.000Z',
                step: 'writing',
                progress: 0,
                total: 0,
            },
            {
                timestamp: '2026-12-18T10:00:15.000Z',
                step: 'finished',
                progress: 0,
                total: 0,
            },
        ];

        expect(stepDurations(history)).toEqual([
            { step: 'fetching', durationMs: 6_000 },
            { step: 'writing', durationMs: 9_000 },
        ]);
    });

    test('has nothing to measure before the second step', () => {
        const history = [
            {
                timestamp: '2026-12-18T10:00:00.000Z',
                step: 'fetching',
                progress: 0,
                total: 0,
            },
        ];

        expect(stepDurations(history)).toEqual([]);
    });
});
