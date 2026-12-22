import type { Scenario } from 'src/checks/scenarios.ts';

const address = {
    firstName: 'Max',
    lastName: 'Mustermann',
    street: 'Musterstraße 1',
    zipcode: '12345',
    city: 'Musterstadt',
    country: { iso: 'GB' },
};

export const guestCustomer: Scenario = {
    name: 'Guest customer max@beispiel.de',
    entity: 'customer',
    key: { field: 'email', value: 'max@beispiel.de' },
    associations: [
        'defaultBillingAddress.country',
        'defaultShippingAddress.country',
    ],
    expected: {
        customerNumber: '20005',
        guest: true,
        accountType: 'private',
        firstName: 'Max',
        lastName: 'Mustermann',
        defaultBillingAddress: address,
        defaultShippingAddress: address,
    },
};
