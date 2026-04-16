import { z } from 'zod';

export interface VersionConfig {
    php: string;
    node: string;
    connectorVersion: string;
}

const majorMinorSchema = z.enum(['5.4', '5.5', '5.6', '5.7']);
type MajorMinor = z.infer<typeof majorMinorSchema>;

const versionMap: Record<MajorMinor, VersionConfig> = {
    '5.4': { php: '7.2', node: '12', connectorVersion: '2.2.0' },
    '5.5': { php: '7.2', node: '12', connectorVersion: '2.2.0' },
    '5.6': { php: '7.3', node: '12', connectorVersion: '2.2.0' },
    '5.7': { php: '7.4', node: '12', connectorVersion: '2.2.0' },
};

export function lookupVersion(version: string): VersionConfig {
    const key = version.split('.').slice(0, 2).join('.');
    const parsed = majorMinorSchema.safeParse(key);

    if (!parsed.success) {
        throw new Error(
            `Unsupported SW5 version: ${version}. Supported: ${majorMinorSchema.options.join(', ')}`
        );
    }

    return versionMap[parsed.data];
}
