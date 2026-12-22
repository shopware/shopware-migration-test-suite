import type { Scenario } from 'src/checks/scenarios.ts';

export const productInactiveVariant: Scenario = {
    name: 'Variant SW10007.1 of a deactivated product',
    entity: 'product',
    key: { field: 'productNumber', value: 'SW10007.1' },
    associations: [],
    // Plugin bug: only the active flag of the variant is used, so it can be sold although its product is deactivated.
    expected: { active: false },
};
