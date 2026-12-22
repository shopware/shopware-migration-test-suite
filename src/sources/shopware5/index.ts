import { $ } from 'bun';
import type { SourceCredentials, SourceSystem } from 'src/sources/index.ts';
import { guestCustomer } from 'src/sources/shopware5/scenarios/guest-customer.ts';
import { order20001 } from 'src/sources/shopware5/scenarios/order-20001.ts';
import { order20002 } from 'src/sources/shopware5/scenarios/order-20002.ts';
import { productFull } from 'src/sources/shopware5/scenarios/product-full.ts';
import { productGermanTexts } from 'src/sources/shopware5/scenarios/product-german-texts.ts';
import { productInactiveVariant } from 'src/sources/shopware5/scenarios/product-inactive-variant.ts';
import { productTranslations } from 'src/sources/shopware5/scenarios/product-translations.ts';
import { productVariants } from 'src/sources/shopware5/scenarios/product-variants.ts';
import { lookupVersion, majorOf } from 'src/sources/shopware5/version-map.ts';

const CONNECTOR_REPOSITORY =
    'https://github.com/shopware/SwagMigrationConnector.git';

const CREDENTIALS: SourceCredentials & { password: string } = {
    apiUsername: 'mts-api',
    password: 'mts-api-password',
    apiKey: 'mts-api-key-12345678901234567890',
};

export const shopware5: SourceSystem = {
    gatewayName: 'api',

    expectedEntityCounts: {
        product: 42,
        category: 9,
        media: 25,
        product_media: 41,
        customer: 3,
        order: 3,
        document: 1,
        promotion: 1,
        product_review: 2,
        customer_wishlist: 1,
        newsletter_recipient: 1,
    },

    scenarios: [
        order20001,
        order20002,
        guestCustomer,
        productFull,
        productGermanTexts,
        productVariants,
        productInactiveVariant,
        productTranslations,
    ],

    validateVersion(version) {
        lookupVersion(version);
    },

    async buildArgs(version) {
        const tags =
            await $`git ls-remote --tags --refs --sort=-v:refname ${CONNECTOR_REPOSITORY}`.quiet();

        return {
            VERSION: version,
            FIXTURE_MAJOR: majorOf(version),
            CONNECTOR_VERSION: parseLatestTag(tags.stdout.toString()),
        };
    },

    envVars(version) {
        const { php, node } = lookupVersion(version);

        return {
            PHP_VERSION: php,
            NODE_VERSION: node,
            MTS_SOURCE_API_USERNAME: CREDENTIALS.apiUsername,
            MTS_SOURCE_API_PASSWORD: CREDENTIALS.password,
            MTS_SOURCE_API_KEY: CREDENTIALS.apiKey,
        };
    },

    credentials() {
        return {
            apiUsername: CREDENTIALS.apiUsername,
            apiKey: CREDENTIALS.apiKey,
        };
    },

    profileName(version) {
        const [major, minor] = version.split('.');

        return `shopware${major}${minor}`;
    },
};

export function parseLatestTag(lsRemoteOutput: string): string {
    const tag = lsRemoteOutput.split('\n')[0]?.split('refs/tags/')[1];

    if (!tag) {
        throw new Error('No SwagMigrationConnector tag found');
    }

    return tag;
}
