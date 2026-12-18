import { describe, expect, test } from 'bun:test';
import { judge } from 'src/checks/verdict.ts';
import { migrationLog } from '../helpers.ts';

const matching = [{ entity: 'product', expected: 42, migrated: 42 }];
const mismatching = [{ entity: 'product', expected: 42, migrated: 41 }];

describe('judge', () => {
    test.each([
        ['a clean run', [], [], matching, true],
        ['info logs', [migrationLog('A', null, 'info')], [], matching, true],
        ['an error', [migrationLog('A', null, 'error')], [], matching, false],
        [
            'a warning',
            [migrationLog('A', null, 'warning')],
            [],
            matching,
            false,
        ],
        [
            'an allowed code',
            [migrationLog('A', null, 'error')],
            ['A'],
            matching,
            true,
        ],
        ['a count mismatch', [], [], mismatching, false],
    ])('judges %s', (_, logs, allowed, counts, success) => {
        expect(judge(logs, allowed, counts).success).toBe(success);
    });
});
