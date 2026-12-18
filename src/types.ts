import { z } from 'zod';
import type { Scenario, ScenarioResult } from 'src/checks/scenarios.ts';

export const sourceTypesSchema = z.enum(['shopware5']);
export type SourceTypes = z.infer<typeof sourceTypesSchema>;

export const environmentConfigSchema = z.object({
    source: z.object({
        type: sourceTypesSchema,
        version: z.string().min(1),
    }),
    target: z.object({
        version: z.string().min(1),
        plugin: z.object({
            name: z.string().min(1),
            version: z.string().min(1),
            localPath: z.string().optional(),
        }),
    }),
    outputDir: z.string().optional(),
});

export type EnvironmentConfig = z.infer<typeof environmentConfigSchema>;

export interface ConnectionInfo {
    sourceInternalUrl: string;
    targetUrl: string;
    targetAdminUser: string;
    targetAdminPassword: string;
    sourceContainerName: string;
    targetContainerName: string;
    sourceProfileName: string;
    sourceGatewayName: string;
    sourceApiKey: string;
    sourceApiUsername: string;
}

export interface Environment {
    connection: ConnectionInfo;
    expectedEntityCounts: Record<string, number>;
    scenarios: Scenario[];
    teardown: () => Promise<void>;
}

export interface EntityCount {
    entity: string;
    expected: number;
    migrated: number;
}

export interface GroupedLog {
    code: string;
    count: number;
    entity: string | null;
    level: string;
}

export interface MigrationResult {
    success: boolean;
    failingLogs: number;
    failingLogGroups: GroupedLog[];
    entityCounts: EntityCount[];
    scenarioResults: ScenarioResult[];
    runId: string;
    elapsedMs: number;
    artifacts: {
        groupedLogs: GroupedLog[];
        rawLogsPath: string;
        stateHistoryPath: string;
        entityCountsPath: string;
    };
}
