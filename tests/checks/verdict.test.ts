import { describe, expect, test } from 'bun:test';
import { judge } from 'src/checks/verdict.ts';
import { migrationLog } from '../helpers.ts';

const matching = [{ entity: 'product', expected: 42, migrated: 42 }];
const mismatching = [{ entity: 'product', expected: 42, migrated: 41 }];
const passing = [{ name: 'Order 20001', mismatches: [] }];
const failing = [
    {
        name: 'Order 20001',
        mismatches: [{ path: 'amountTotal', expected: 26.4, actual: 26.39 }],
    },
];
const error = migrationLog('A', null, 'error');

describe('judge', () => {
    test.each([
        ['a clean run', [], [], matching, passing, true],
        [
            'info logs',
            [migrationLog('A', null, 'info')],
            [],
            matching,
            passing,
            true,
        ],
        ['an error', [error], [], matching, passing, false],
        [
            'a warning',
            [migrationLog('A', null, 'warning')],
            [],
            matching,
            passing,
            false,
        ],
        ['an allowed code', [error], ['A'], matching, passing, true],
        ['a count mismatch', [], [], mismatching, passing, false],
        ['a scenario mismatch', [], [], matching, failing, false],
    ])('judges %s', (_, logs, allowed, counts, scenarios, success) => {
        expect(judge(logs, allowed, counts, scenarios).success).toBe(success);
    });
});
