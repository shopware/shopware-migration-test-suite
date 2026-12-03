import { $ } from 'bun';
import { z } from 'zod';
import type { SourceCredentials, SourceSystem } from 'src/sources/index.ts';
import { lookupVersion } from 'src/sources/shopware5/version-map.ts';

const versionFormatSchema = z
    .string()
    .regex(/^\d+\.\d+/, 'Version must start with major.minor (e.g. 5.7.14)');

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
        customer: 3,
        order: 3,
        document: 1,
        promotion: 1,
        product_review: 2,
        customer_wishlist: 1,
        newsletter_recipient: 1,
    },

    validateVersion(version) {
        lookupVersion(version);
    },

    async buildArgs(version) {
        const tags =
            await $`git ls-remote --tags --refs --sort=-v:refname ${CONNECTOR_REPOSITORY}`.quiet();

        return {
            VERSION: version,
            CONNECTOR_VERSION: parseLatestTag(tags.stdout.toString()),
        };
    },

    envVars(version) {
        const { php, node } = lookupVersion(version);

        return {
            PHP_VERSION: php,
            NODE_VERSION: node,
            MTS_SOURCE_VERSION: version,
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
        const parsed = versionFormatSchema.parse(version);

        const [major, minor] = parsed.split('.');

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
