import { z } from 'zod';

export const sourceTypesSchema = z.enum(['shopware5', 'shopware6', 'magento']);
export type SourceTypes = z.infer<typeof sourceTypesSchema>;

export const gatewayTypesSchema = z.enum(['api', 'local']);
export type GatewayTypes = z.infer<typeof gatewayTypesSchema>;

export interface EnvironmentConfig {
    source: {
        type: SourceTypes;
        version: string;
        gatewayName?: GatewayTypes;
    };
    target: {
        version: string;
        plugin: {
            name: string;
            version: string;
            localPath?: string;
        };
    };
    outputDir?: string;
}

export interface ConnectionInfo {
    sourceUrl: string;
    targetUrl: string;
    targetAdminUser: string;
    targetAdminPassword: string;
    sourceContainerName: string;
    targetContainerName: string;
    sourceProfileName: string;
    sourceGatewayName: GatewayTypes;
    sourceApiKey: string;
    sourceApiUsername: string;
}

export interface Environment {
    connection: ConnectionInfo;
    teardown: () => Promise<void>;
}

export interface GroupedLog {
    code: string;
    count: number;
    entity: string | null;
    level: string;
}

export interface MigrationResult {
    success: boolean;
    unresolvedErrors: number;
    runId: string;
    artifacts: {
        groupedLogs: GroupedLog[];
        rawLogsPath: string;
        stateHistoryPath: string;
    };
}
