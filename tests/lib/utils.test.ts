import { describe, expect, test } from 'bun:test';
import { parseNameVersion } from 'src/lib/utils.ts';

describe('parseNameVersion', () => {
    test('splits name and version', () => {
        expect(parseNameVersion('source', 'shopware5:5.7.14')).toEqual({
            name: 'shopware5',
            version: '5.7.14',
        });
    });

    test('splits at the first colon only', () => {
        expect(parseNameVersion('plugin', 'Swag:1.0.0:rc')).toEqual({
            name: 'Swag',
            version: '1.0.0:rc',
        });
    });

    test('rejects a missing value', () => {
        expect(() => parseNameVersion('source', undefined)).toThrow(
            'Missing required flag: --source'
        );
    });

    test('rejects a value without version', () => {
        expect(() =>
            parseNameVersion('plugin', 'SwagMigrationAssistant')
        ).toThrow('--plugin must be in the form name:version');
    });
});
