import { describe, expect, test } from 'bun:test';
import { findFailingLogs, groupLogs } from 'src/checks/logs.ts';
import { migrationLog } from '../helpers.ts';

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
