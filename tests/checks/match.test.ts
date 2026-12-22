import { describe, expect, test } from 'bun:test';
import { matchPartial } from 'src/checks/match.ts';

describe('matchPartial', () => {
    test('compares only the listed keys and names the nested path', () => {
        const actual = {
            orderNumber: '20001',
            currency: { isoCode: 'USD', factor: 1 },
            extensions: [],
        };

        expect(matchPartial({ currency: { isoCode: 'EUR' } }, actual)).toEqual([
            { path: 'currency.isoCode', expected: 'EUR', actual: 'USD' },
        ]);
    });

    test('matches array elements in any order', () => {
        const actual = [
            { type: 'credit', totalPrice: -2.5 },
            { type: 'product', totalPrice: 25 },
        ];

        expect(
            matchPartial([{ type: 'product' }, { type: 'credit' }], actual)
        ).toEqual([]);
    });

    test('uses each actual element only once', () => {
        expect(
            matchPartial(
                [{ type: 'product' }, { type: 'product' }],
                [{ type: 'product' }, { type: 'credit' }],
                'lineItems'
            )
        ).toEqual([
            {
                path: 'lineItems[1]',
                expected: { type: 'product' },
                actual: [{ type: 'product' }, { type: 'credit' }],
            },
        ]);
    });

    test('names the nested path in an array with a single element', () => {
        expect(
            matchPartial(
                { calculatedTaxes: [{ taxRate: 19, tax: 0.62 }] },
                { calculatedTaxes: [{ taxRate: 15.9, tax: 0.62 }] }
            )
        ).toEqual([
            { path: 'calculatedTaxes[0].taxRate', expected: 19, actual: 15.9 },
        ]);
    });

    test('reports a different array length', () => {
        expect(
            matchPartial(
                { calculatedTaxes: [{ taxRate: 19 }] },
                { calculatedTaxes: [] }
            )
        ).toEqual([
            {
                path: 'calculatedTaxes',
                expected: [{ taxRate: 19 }],
                actual: [],
            },
        ]);
    });

    test('compares numbers to 2 decimals', () => {
        expect(matchPartial({ tax: 4.21 }, { tax: 4.2124 })).toEqual([]);
        expect(matchPartial({ tax: 4.21 }, { tax: 4.22 })).toEqual([
            { path: 'tax', expected: 4.21, actual: 4.22 },
        ]);
    });

    test('does not treat a missing value as zero', () => {
        expect(matchPartial({ shippingTotal: 0 }, {})).toEqual([
            { path: 'shippingTotal', expected: 0, actual: undefined },
        ]);
    });
});
