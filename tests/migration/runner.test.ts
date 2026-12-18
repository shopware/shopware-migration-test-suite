import { describe, expect, test } from 'bun:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
    autoResolvePremapping,
    runMigration,
    type RunClient,
    type StateSnapshot,
    stepDurations,
    waitForFinishedRun,
} from 'src/migration/runner.ts';
import { migrationLog } from '../helpers.ts';
import type { MigrationRun, PremappingItem } from 'src/target/api.ts';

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

            const failingLogs = await readFile(
                join(outputDir, 'migration', 'failing-logs.json'),
                'utf8'
            );

            expect(JSON.parse(failingLogs)).toEqual([
                { code: 'A', count: 1, entity: 'product', level: 'error' },
            ]);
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
