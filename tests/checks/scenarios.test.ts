import { describe, expect, test } from 'bun:test';
import { checkScenario, matchPartial } from 'src/checks/scenarios.ts';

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
                actual: 'no matching element',
            },
        ]);
    });

    test('reports a different array length', () => {
        expect(
            matchPartial(
                { calculatedTaxes: [{ taxRate: 19 }] },
                { calculatedTaxes: [] }
            )
        ).toEqual([{ path: 'calculatedTaxes.length', expected: 1, actual: 0 }]);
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

describe('checkScenario', () => {
    test('reports a root record that was not migrated', () => {
        const scenario = {
            name: 'Order 20001',
            entity: 'order',
            key: { field: 'orderNumber', value: '20001' },
            associations: [],
            expected: { amountTotal: 26.4 },
        };

        expect(checkScenario(scenario, null).mismatches).toEqual([
            { path: 'orderNumber', expected: '20001', actual: 'not found' },
        ]);
    });
});
