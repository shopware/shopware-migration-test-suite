import { GatewayTypes, SourceTypes } from 'src/core/types.ts';

export interface SourceCredentials {
    apiUsername: string;
    apiKey: string;
}

export interface SourceSystem {
    readonly type: SourceTypes;
    buildArgs(version: string): Record<string, string>;
    envVars(version: string): Record<string, string>;
    credentials(): SourceCredentials;
    validateVersion(version: string): void;
    profileName(version: string): string;
    readonly defaultGateway: GatewayTypes;
}

const registry = new Map<string, SourceSystem>();

export function registerSourceSystem(source: SourceSystem): void {
    registry.set(source.type, source);
}

export function resolveSourceSystem(type: string): SourceSystem {
    const source = registry.get(type);

    if (!source) {
        throw new Error(
            `Unknown source system: '${type}'. Available: ${[...registry.keys()].join(', ') || 'none registered'}`
        );
    }

    return source;
}
