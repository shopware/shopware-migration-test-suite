import { z } from 'zod';

export interface VersionConfig {
    php: string;
    node: string;
    dumpRelease: string;
}

const majorSchema = z.enum(['5.4', '5.5', '5.6', '5.7']);
type Major = z.infer<typeof majorSchema>;

export const SOURCE_DUMP_MAJOR: Major = '5.7';

export const versionMap: Record<Major, VersionConfig> = {
    '5.4': { php: '7.2', node: '12', dumpRelease: '5.4.6' },
    '5.5': { php: '7.2', node: '12', dumpRelease: '5.5.10' },
    '5.6': { php: '7.3', node: '12', dumpRelease: '5.6.10' },
    '5.7': { php: '7.4', node: '12', dumpRelease: '5.7.14' },
};

export function majorOf(version: string): string {
    return version.split('.').slice(0, 2).join('.');
}

export function lookupVersion(version: string): VersionConfig {
    const parsed = majorSchema.safeParse(majorOf(version));

    if (!parsed.success) {
        throw new Error(
            `Unsupported SW5 version: ${version}. Supported: ${majorSchema.options.join(', ')}`
        );
    }

    return versionMap[parsed.data];
}
