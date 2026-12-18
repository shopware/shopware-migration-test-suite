import { describe, expect, test } from 'bun:test';
import { compareEntityCounts } from 'src/checks/entity-counts.ts';

describe('compareEntityCounts', () => {
    test('compares the migrated difference with the expected count', () => {
        expect(
            compareEntityCounts(
                { product: 42, media: 25 },
                { product: 16, media: 12 },
                { product: 58, media: 36 }
            )
        ).toEqual([
            { entity: 'product', expected: 42, migrated: 42 },
            { entity: 'media', expected: 25, migrated: 24 },
        ]);
    });

    test('treats a missing count as zero', () => {
        expect(compareEntityCounts({ order: 0 }, {}, {})).toEqual([
            { entity: 'order', expected: 0, migrated: 0 },
        ]);
    });
});
