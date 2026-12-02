import { describe, expect, test } from 'bun:test';
import { autoResolvePremapping, groupLogs } from 'src/core/runner.ts';
import type { MigrationLog, PremappingItem } from 'src/target/api.ts';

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

describe('groupLogs', () => {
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
        };
    }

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
