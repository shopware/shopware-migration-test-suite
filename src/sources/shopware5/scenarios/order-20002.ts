import type { Scenario } from 'src/checks/scenarios.ts';

export const order20002: Scenario = {
    name: 'Order 20002 of a company customer with a separate shipping address paid by invoice',
    entity: 'order',
    key: { field: 'orderNumber', value: '20002' },
    associations: [
        'orderCustomer.customer',
        'billingAddress.country',
        'lineItems',
        'deliveries.shippingOrderAddress.country',
        'transactions.paymentMethod',
    ],
    expected: {
        amountTotal: 8.9,
        amountNet: 7.48,
        positionPrice: 5,
        shippingTotal: 3.9,
        orderCustomer: {
            email: 'jane@example.com',
            customerNumber: '20004',
            // Plugin gap: a native checkout copies the customer company here, the admin order list shows and searches it.
            company: 'Example Company GmbH',
            vatIds: ['DE123456789'],
            customer: { accountType: 'business', vatIds: ['DE123456789'] },
        },
        billingAddress: {
            company: 'Example Company GmbH',
            department: 'Product',
            firstName: 'Jane',
            lastName: 'Doe',
            street: 'Example Street 102',
            zipcode: '45346',
            city: 'City of Example',
            country: { iso: 'GB' },
        },
        deliveries: [
            {
                shippingOrderAddress: {
                    company: 'Other Company AG',
                    department: 'Billing',
                    firstName: 'Chief',
                    lastName: 'Officer',
                    street: 'Other Street 123',
                    zipcode: '22848',
                    city: 'New Example',
                    country: { iso: 'GB' },
                },
            },
        ],
        transactions: [
            { paymentMethod: { technicalName: 'payment_invoicepayment' } },
        ],
        lineItems: [
            {
                type: 'product',
                label: 'Main product base price calculation',
                quantity: 1,
                unitPrice: 5,
                totalPrice: 5,
                payload: { productNumber: 'SW10010' },
            },
        ],
    },
};
