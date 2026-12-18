import { describe, expect, test } from 'bun:test';
import { parseLatestTag, shopware5 } from 'src/sources/shopware5/index.ts';
import { lookupVersion, majorOf } from 'src/sources/shopware5/version-map.ts';

describe('lookupVersion', () => {
    test.each([
        ['5.4.6', '7.2'],
        ['5.5.10', '7.2'],
        ['5.6.10', '7.3'],
        ['5.7.14', '7.4'],
    ])('maps %s to php %s', (version, php) => {
        expect(lookupVersion(version).php).toBe(php);
    });

    test.each(['5.3.0', '6.7.2.2', 'latest'])('rejects %s', (version) => {
        expect(() => lookupVersion(version)).toThrow(
            `Unsupported SW5 version: ${version}`
        );
    });
});

describe('shopware5.profileName', () => {
    test.each([
        ['5.4.6', 'shopware54'],
        ['5.7.14', 'shopware57'],
    ])('maps %s to %s', (version, profileName) => {
        expect(shopware5.profileName(version)).toBe(profileName);
    });
});

describe('majorOf', () => {
    test.each([
        ['5.4.6', '5.4'],
        ['5.7.14', '5.7'],
    ])('maps %s to %s', (version, major) => {
        expect(majorOf(version)).toBe(major);
    });
});

describe('parseLatestTag', () => {
    test('takes the first tag of a version sorted ls-remote output', () => {
        const output = [
            '202b36ff\trefs/tags/2.10.0',
            '7ae47a47\trefs/tags/2.4.0',
        ].join('\n');

        expect(parseLatestTag(output)).toBe('2.10.0');
    });

    test('rejects an empty output', () => {
        expect(() => parseLatestTag('')).toThrow(
            'No SwagMigrationConnector tag found'
        );
    });
});
