import { z } from 'zod';
import type { SourceCredentials, SourceSystem } from 'src/sources/registry.ts';
import { lookupVersion } from 'src/sources/shopware5/version-map.ts';

const versionFormatSchema = z
    .string()
    .regex(/^\d+\.\d+/, 'Version must start with major.minor (e.g. 5.7.14)');

const CREDENTIALS: SourceCredentials & { password: string } = {
    apiUsername: 'mts-api',
    password: 'mts-api-password',
    apiKey: 'mts-api-key-12345678901234567890',
};

export const shopware5: SourceSystem = {
    type: 'shopware5',
    defaultGateway: 'api',

    validateVersion(version) {
        lookupVersion(version);
    },

    buildArgs(version) {
        const { connectorVersion } = lookupVersion(version);

        return { VERSION: version, CONNECTOR_VERSION: connectorVersion };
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
        const parsed = versionFormatSchema.parse(version);

        const [major, minor] = parsed.split('.');

        return `shopware${major}${minor}`;
    },
};
