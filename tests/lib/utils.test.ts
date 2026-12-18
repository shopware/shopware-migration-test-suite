import { describe, expect, test } from 'bun:test';
import { parseNameVersion, retry } from 'src/lib/utils.ts';

describe('parseNameVersion', () => {
    test('splits at the first colon only', () => {
        expect(parseNameVersion('plugin', 'Swag:1.0.0:rc')).toEqual({
            name: 'Swag',
            version: '1.0.0:rc',
        });
    });

    test('rejects a missing value or version', () => {
        expect(() => parseNameVersion('source', undefined)).toThrow(
            'Missing required flag: --source'
        );
        expect(() =>
            parseNameVersion('plugin', 'SwagMigrationAssistant')
        ).toThrow('--plugin must be in the form name:version');
    });
});

describe('retry', () => {
    test('retries until the task succeeds', async () => {
        const retries: number[] = [];
        let calls = 0;

        const result = await retry(
            async () => {
                calls += 1;

                if (calls < 3) {
                    throw new Error('not yet');
                }

                return 'ready';
            },
            5,
            0,
            (attempt) => retries.push(attempt)
        );

        expect(result).toBe('ready');
        expect(retries).toEqual([1, 2]);
    });

    test('rethrows the last error after the final attempt', async () => {
        let calls = 0;

        const task = async () => {
            calls += 1;

            throw new Error(`attempt ${calls}`);
        };

        await expect(retry(task, 3, 0)).rejects.toThrow('attempt 3');
        expect(calls).toBe(3);
    });
});
