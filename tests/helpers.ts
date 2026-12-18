import type { MigrationLog } from 'src/target/api.ts';

export function migrationLog(
    code: string,
    entityName: string | null,
    level: string,
    overrides: Partial<MigrationLog> = {}
): MigrationLog {
    return {
        id: crypto.randomUUID(),
        runId: 'run',
        code,
        entityName,
        level,
        fieldName: null,
        sourceData: null,
        exceptionMessage: null,
        ...overrides,
    };
}
