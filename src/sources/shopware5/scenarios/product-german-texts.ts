import type { Scenario } from 'src/checks/scenarios.ts';

export const productGermanTexts: Scenario = {
    name: 'Product SW10012 keeps the texts of the German shop',
    entity: 'product',
    key: { field: 'productNumber', value: 'SW10012' },
    language: 'de-DE',
    associations: [],
    expected: {
        // The fixture is inverted: the German shop has English texts.
        translated: {
            name: 'Main product with cross-selling',
            metaTitle: 'Buy fresh fish',
            // Plugin bug: the text is written for the system language only, a translation then replaces it.
            metaDescription: 'Fresh fish from the North Sea',
            keywords: 'fish, fresh',
            packUnit: 'Tin',
            customFields: {
                migration_mts_product_attr1: 'Caught in the North Sea',
            },
        },
    },
};
