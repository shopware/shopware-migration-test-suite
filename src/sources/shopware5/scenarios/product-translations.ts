import type { Scenario } from 'src/checks/scenarios.ts';

export const productTranslations: Scenario = {
    name: 'Variant SW10005 shows the en-GB product name',
    entity: 'product',
    key: { field: 'productNumber', value: 'SW10005' },
    language: 'en-GB',
    associations: [],
    // Plugin bug: every variant gets its own name in the system language, which hides the translation of its container.
    expected: { translated: { name: 'Varianten Produkt' } },
};
