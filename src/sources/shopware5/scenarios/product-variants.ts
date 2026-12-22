import type { Scenario } from 'src/checks/scenarios.ts';

const colorAndSize = (color: string, size: string) => [
    { name: color, group: { name: 'Color' } },
    { name: size, group: { name: 'Size' } },
];

const variant = (number: string, color: string, size: string) => ({
    productNumber: number,
    active: true,
    stock: 75,
    options: colorAndSize(color, size),
});

export const productVariants: Scenario = {
    name: 'Product SW10009 with 12 variants',
    entity: 'product',
    key: { field: 'productNumber', value: 'SW10009.8M' },
    associations: [
        'tax',
        'manufacturer',
        'deliveryTime',
        'categories',
        'visibilities.salesChannel',
        'configuratorSettings.option.group.options',
        'properties.group',
        'children.options.group',
        'children.cover.media',
    ],
    expected: {
        name: 'Product with selection-configurator',
        active: true,
        parentId: null,
        childCount: 12,
        variantListingConfig: { displayParent: true },
        tax: { taxRate: 19 },
        manufacturer: { name: 'Shopware Fashion' },
        deliveryTime: { min: 2, max: 3, unit: 'day' },
        price: [{ net: 21.01, gross: 25 }],
        categories: [{ name: 'men' }],
        visibilities: [{ visibility: 30, salesChannel: { name: 'German' } }],
        configuratorSettings: [
            { option: { name: 'Red', group: { name: 'Color' } } },
            { option: { name: 'Blue', group: { name: 'Color' } } },
            { option: { name: 'White', group: { name: 'Color' } } },
            { option: { name: 'S', group: { name: 'Size' } } },
            { option: { name: 'M', group: { name: 'Size' } } },
            { option: { name: 'L', group: { name: 'Size' } } },
            { option: { name: 'XL', group: { name: 'Size' } } },
        ],
        properties: [
            { name: 'S', group: { name: 'Size' } },
            { name: 'M', group: { name: 'Size' } },
            { name: 'L', group: { name: 'Size' } },
            { name: 'XL', group: { name: 'Size' } },
            { name: 'Cotton', group: { name: 'Material' } },
            { name: 'Polyester', group: { name: 'Material' } },
            { name: 'Men', group: { name: 'Target group' } },
            {
                name: 'Selection configurator',
                group: { name: 'Product types' },
            },
        ],
        children: [
            variant('SW10009', 'Red', 'S'),
            {
                ...variant('SW10009.1', 'Red', 'M'),
                price: [{ gross: 25, listPrice: { gross: 50 } }],
            },
            {
                ...variant('SW10009.2', 'Red', 'L'),
                stock: 0,
                isCloseout: true,
                available: false,
            },
            variant('SW10009.3', 'Red', 'XL'),
            variant('SW10009.4', 'Blue', 'S'),
            variant('SW10009.5', 'Blue', 'M'),
            {
                ...variant('SW10009.6', 'Blue', 'L'),
                price: [{ gross: 25, listPrice: null }],
                cover: { media: { title: 'hose_blue' } },
            },
            variant('SW10009.7', 'Blue', 'XL'),
            {
                ...variant('SW10009.8', 'White', 'S'),
                cover: { media: { title: 'hose_white' } },
            },
            variant('SW10009.9', 'White', 'M'),
            variant('SW10009.10', 'White', 'L'),
            variant('SW10009.11', 'White', 'XL'),
        ],
    },
};
