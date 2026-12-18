import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { parseLatestTag } from 'src/sources/shopware5/index.ts';
import {
    lookupVersion,
    majorOf,
    versionMap,
} from 'src/sources/shopware5/version-map.ts';

const FIXTURE_DIR = join(import.meta.dir, '../../../fixtures/shopware5');

describe('lookupVersion', () => {
    test('maps a supported release to its config', () => {
        expect(lookupVersion('5.7.14').php).toBe('7.4');
    });

    test.each(['5.3.0', '6.7.2.2', 'latest'])('rejects %s', (version) => {
        expect(() => lookupVersion(version)).toThrow(
            `Unsupported SW5 version: ${version}`
        );
    });
});

describe('versionMap', () => {
    test.each(Object.entries(versionMap))(
        '%s has a matching dump release and fixture',
        async (major, config) => {
            expect(majorOf(config.dumpRelease)).toBe(major);
            expect(
                await Bun.file(join(FIXTURE_DIR, `${major}.sql`)).exists()
            ).toBe(true);
        }
    );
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
