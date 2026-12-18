import { describe, expect, spyOn, test } from 'bun:test';
import { formatTable, log, LogType } from 'src/output/log.ts';

describe('formatTable', () => {
    test('sizes columns from the longest cell and right aligns numbers', () => {
        const rows = [
            ['product', '42', '/ 42'],
            ['newsletter_recipient', '1', '/ 1'],
        ];

        expect(formatTable(rows, [1])).toEqual([
            'product               42  / 42',
            'newsletter_recipient   1  / 1',
        ]);
    });
});

describe('log', () => {
    test('prints a done step with its marker and duration', () => {
        const write = spyOn(process.stdout, 'write').mockImplementation(
            () => true
        );

        try {
            log('Source ready', LogType.Done, 32_000);

            expect(Bun.stripANSI(String(write.mock.calls[0][0]))).toBe(
                `  ✓ ${'Source ready'.padEnd(40)}    32s\n`
            );
        } finally {
            write.mockRestore();
        }
    });
});
