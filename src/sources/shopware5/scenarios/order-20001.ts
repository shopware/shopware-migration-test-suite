import type { Scenario } from 'src/checks/scenarios.ts';

export const order20001: Scenario = {
    name: 'Order 20001 with a variant and a percentage voucher',
    entity: 'order',
    key: { field: 'orderNumber', value: '20001' },
    associations: [
        'currency',
        'orderCustomer',
        'lineItems',
        'deliveries.shippingMethod',
        'deliveries.shippingOrderAddress.country',
        'transactions.paymentMethod',
    ],
    expected: {
        amountTotal: 26.4,
        amountNet: 22.19,
        positionPrice: 22.5,
        shippingTotal: 3.9,
        taxStatus: 'gross',
        currency: { isoCode: 'EUR' },
        orderCustomer: { email: 'john@example.com', customerNumber: '20003' },
        // Plugin bug: OrderConverter writes an empty tax collection, so SW6 invoices show no tax lines.
        price: { calculatedTaxes: [{ taxRate: 19, tax: 4.21 }] },
        shippingCosts: { calculatedTaxes: [{ taxRate: 19, tax: 0.62 }] },
        lineItems: [
            {
                type: 'product',
                label: 'Product with selection-configurator Blue L',
                quantity: 1,
                unitPrice: 25,
                totalPrice: 25,
                payload: { productNumber: 'SW10009.6' },
                price: { calculatedTaxes: [{ taxRate: 19, tax: 3.99 }] },
            },
            {
                // Intended: OrderConverter turns every negative line that is not a product into a credit, a native checkout writes a promotion.
                type: 'credit',
                label: 'Voucher 10 %',
                quantity: 1,
                totalPrice: -2.5,
                price: { calculatedTaxes: [{ taxRate: 19, tax: -0.4 }] },
            },
        ],
        deliveries: [
            {
                shippingMethod: { name: 'Standard shipping' },
                shippingOrderAddress: {
                    street: 'Example Street 12',
                    zipcode: '12345',
                    city: 'Examplecity',
                    country: { iso: 'GB' },
                },
            },
        ],
        transactions: [
            { paymentMethod: { technicalName: 'payment_prepayment' } },
        ],
    },
};
