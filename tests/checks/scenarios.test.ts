import { describe, expect, test } from 'bun:test';
import { checkScenario, checkScenarios } from 'src/checks/scenarios.ts';
import { TargetAdminApiClient } from 'src/target/api.ts';

const scenario = {
    name: 'Order 20001',
    entity: 'order',
    key: { field: 'orderNumber', value: '20001' },
    associations: [],
    expected: { amountTotal: 26.4 },
};

describe('checkScenario', () => {
    test('reports a root record that was not migrated', () => {
        expect(checkScenario(scenario, null).mismatches).toEqual([
            { path: 'orderNumber', expected: '20001', actual: 'not found' },
        ]);
    });
});

describe('checkScenarios', () => {
    test('keeps the other results when one lookup fails', async () => {
        const client = new TargetAdminApiClient('', '', '');

        client.searchOne = async (entity) => {
            if (entity === 'broken') {
                throw new Error('400');
            }

            return { amountTotal: 26.4 };
        };

        const results = await checkScenarios(client, [
            { ...scenario, entity: 'broken' },
            scenario,
        ]);

        expect(results.map((result) => result.mismatches)).toEqual([
            [{ path: 'orderNumber', expected: '20001', actual: '400' }],
            [],
        ]);
    });
});
