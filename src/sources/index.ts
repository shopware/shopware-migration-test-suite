import type { Scenario } from 'src/checks/scenarios.ts';
import { shopware5 } from 'src/sources/shopware5/index.ts';
import type { SourceTypes } from 'src/types.ts';

export interface SourceCredentials {
    apiUsername: string;
    apiKey: string;
}

export interface SourceSystem {
    readonly gatewayName: string;
    readonly expectedEntityCounts: Record<string, number>;
    readonly scenarios: Scenario[];
    buildArgs(version: string): Promise<Record<string, string>>;
    envVars(version: string): Record<string, string>;
    credentials(): SourceCredentials;
    validateVersion(version: string): void;
    profileName(version: string): string;
}

export const sources: Record<SourceTypes, SourceSystem> = { shopware5 };
