import { describe, expect, test } from 'bun:test';
import { formatRawLog } from 'src/migration/artifacts.ts';
import { migrationLog } from '../helpers.ts';

describe('formatRawLog', () => {
    test('appends the exception message', () => {
        expect(
            formatRawLog(
                migrationLog('SWAG_MIGRATION_RUN_EXCEPTION', 'media', 'error', {
                    exceptionMessage: 'Provided file is invalid',
                })
            )
        ).toBe(
            '[error] SWAG_MIGRATION_RUN_EXCEPTION media: Provided file is invalid'
        );
    });

    test('marks a missing entity', () => {
        expect(formatRawLog(migrationLog('A', null, 'info'))).toBe(
            '[info] A -'
        );
    });

    test('appends the field and the source data', () => {
        expect(
            formatRawLog(
                migrationLog(
                    'SWAG_MIGRATION_CONVERT_CHILD_ENTITY_FAILED',
                    'product_media',
                    'warning',
                    {
                        fieldName: 'mediaId',
                        sourceData: { id: '7', media: null },
                    }
                )
            )
        ).toBe(
            '[warning] SWAG_MIGRATION_CONVERT_CHILD_ENTITY_FAILED product_media.mediaId {"id":"7","media":null}'
        );
    });
});
