import { describe, expect, test } from 'bun:test';
import { formatRawLog } from 'src/migration/artifacts.ts';
import { migrationLog } from '../helpers.ts';

describe('formatRawLog', () => {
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
