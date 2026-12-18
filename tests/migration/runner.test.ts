import { describe, expect, test } from 'bun:test';
import {
    autoResolvePremapping,
    type RunClient,
    type StateSnapshot,
    waitForFinishedRun,
} from 'src/migration/runner.ts';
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
