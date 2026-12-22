import type { Scenario } from 'src/checks/scenarios.ts';

export const productFull: Scenario = {
    name: 'Product SW10012 with all product data',
    entity: 'product',
    key: { field: 'productNumber', value: 'SW10012' },
    associations: [
        'tax',
        'unit',
        'manufacturer',
        'deliveryTime',
        'categories',
        'visibilities.salesChannel',
        'cover.media.mediaFolder',
        'prices.rule',
        'properties.group',
        'crossSellings.assignedProducts.product',
        'productReviews.customer',
        'productReviews.salesChannel',
    ],
    expected: {
        active: true,
        parentId: null,
        stock: 10,
        available: true,
        isCloseout: false,
        shippingFree: false,
        markAsTopseller: true,
        manufacturerNumber: 'FISH-12',
        ean: '4006381333931',
        weight: 0.5,
        width: 10,
        height: 5,
        length: 20,
        minPurchase: 2,
        purchaseSteps: 2,
        // Plugin bug: Shopware 5 reads 0 as "use the shop limit", Shopware 6 as "cannot be bought".
        maxPurchase: null,
        purchaseUnit: 500,
        referenceUnit: 1000,
        releaseDate: '2017-11-01T00:00:00.000+00:00',
        tax: { taxRate: 7 },
        unit: { shortCode: 'g', name: 'Gram' },
        manufacturer: {
            name: 'Shopware Food',
            link: 'https://www.example.com',
            description: 'Food for every day',
        },
        // Plugin bug: a single number becomes the minimum only, the maximum stays 0.
        deliveryTime: { min: 7, max: 7, unit: 'day' },
        price: [{ net: 10, gross: 10.7, listPrice: { net: 12, gross: 12.84 } }],
        purchasePrices: [{ net: 2.5 }],
        prices: [
            {
                quantityStart: 1,
                quantityEnd: 9,
                rule: { name: 'Default' },
                price: [{ net: 10, gross: 10.7 }],
            },
            {
                quantityStart: 10,
                quantityEnd: null,
                rule: { name: 'Default' },
                price: [{ net: 9, gross: 9.63 }],
            },
            {
                quantityStart: 1,
                quantityEnd: null,
                rule: { name: 'B2B / Reseller ' },
                price: [{ net: 8, gross: 8.56 }],
            },
        ],
        categories: [{ name: 'Fish' }],
        visibilities: [{ visibility: 30, salesChannel: { name: 'German' } }],
        cover: {
            media: {
                title: 'fisch',
                alt: 'Fresh fish on ice',
                mimeType: 'image/jpeg',
                fileExtension: 'jpg',
                fileSize: 37707,
                mediaFolder: { name: 'Artikel' },
            },
        },
        properties: [
            { name: 'Fish', group: { name: 'Ingredients' } },
            {
                name: 'Product with equipment',
                group: { name: 'Product types' },
            },
            {
                name: 'Product with similar article',
                group: { name: 'Product types' },
            },
        ],
        crossSellings: [
            {
                name: 'Similar Items',
                active: true,
                assignedProducts: [
                    { product: { productNumber: 'SW10011' } },
                    { product: { productNumber: 'SW10013' } },
                ],
            },
            {
                name: 'Accessory Items',
                active: true,
                assignedProducts: [{ product: { productNumber: 'SW10010' } }],
            },
        ],
        productReviews: [
            {
                title: 'Ok, aber nicht wieder',
                points: 3,
                status: true,
                comment: 'Thank you for your review',
                salesChannel: { name: 'German' },
                // Plugin bug: the customer is looked up by email, but its mapping is stored by id.
                customer: { email: 'john@example.com' },
            },
        ],
        // The fixture is inverted: the English shop has German texts.
        translated: {
            name: 'Hauptartikel mit Cross-Selling',
            description: '<p>Deutsche Übersetzung</p>',
            metaTitle: 'Frischen Fisch kaufen',
            metaDescription: 'Frischer Fisch aus der Nordsee',
            keywords: 'Fisch, frisch',
            packUnit: 'Dose',
            customFields: {
                migration_mts_product_attr1: 'In der Nordsee gefangen',
                migration_mts_product_attr4: true,
                migration_mts_product_attr5: 42,
                migration_mts_product_attr6: 'frozen',
            },
        },
    },
};
