import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { fetchWithTimeout } from 'src/lib/utils.ts';

const MIGRATION_PREFIX = '/api/_action/migration';
const LOG_PAGE_SIZE = 500;

interface OAuthTokenResponse {
    access_token: string;
}

export interface ConnectionParams {
    connectionName: string;
    profileName: string;
    gatewayName: string;
    credentials: Record<string, string>;
}

export interface DataSelection {
    id: string;
    entityNames: string[];
    total: number;
}

export interface PremappingItem {
    entity: string;
    mapping: Array<{
        sourceId: string;
        description: string;
        destinationUuid: string;
    }>;
    choices: Array<{ uuid: string; description: string }>;
}

const migrationRunSchema = z.object({
    id: z.string(),
    step: z.string(),
    progress: z.object({ progress: z.number(), total: z.number() }).nullable(),
});

const migrationLogSchema = z.object({
    id: z.string(),
    runId: z.string(),
    level: z.string(),
    code: z.string(),
    entityName: z.string().nullable(),
    fieldName: z.string().nullable(),
    sourceData: z.unknown(),
    exceptionMessage: z.string().nullable(),
});

const runResponseSchema = z.object({ data: migrationRunSchema });
const logsResponseSchema = z.object({ data: z.array(migrationLogSchema) });
const countResponseSchema = z.object({ total: z.number() });
const searchOneResponseSchema = z.object({ data: z.array(z.unknown()) });
const languageSchema = z.object({ id: z.string() });

interface AssociationCriteria {
    [name: string]: { associations: AssociationCriteria };
}

export type MigrationRun = z.infer<typeof migrationRunSchema>;
export type MigrationLog = z.infer<typeof migrationLogSchema>;

export class TargetAdminApiClient {
    private token: string | null = null;

    constructor(
        private readonly baseUrl: string,
        private readonly username: string,
        private readonly password: string
    ) {}

    async login(): Promise<void> {
        const response = await fetchWithTimeout(
            `${this.baseUrl}/api/oauth/token`,
            15_000,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    grant_type: 'password',
                    client_id: 'administration',
                    username: this.username,
                    password: this.password,
                    scopes: 'write',
                }),
            }
        );

        if (!response.ok) {
            throw new Error(
                `Login failed: ${response.status} ${await response.text()}`
            );
        }

        const data = (await response.json()) as OAuthTokenResponse;
        this.token = data.access_token;
    }

    private get authHeaders(): Record<string, string> {
        if (!this.token)
            throw new Error('Not authenticated — call login() first');

        return {
            Authorization: `Bearer ${this.token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
        };
    }

    private async request<T>(
        method: 'GET' | 'POST' | 'PATCH',
        path: string,
        body?: unknown,
        schema?: z.ZodType<T>,
        headers: Record<string, string> = {}
    ): Promise<T> {
        let response = await this.send(method, path, body, headers);

        if (response.status === 401) {
            await this.login();

            response = await this.send(method, path, body, headers);
        }

        if (!response.ok) {
            const text = await response.text().catch(() => '');
            throw new Error(`${method} ${path} → ${response.status}: ${text}`);
        }

        const text = await response.text();
        const json: unknown = text ? JSON.parse(text) : null;

        if (!schema) {
            return json as T;
        }

        const parsed = schema.safeParse(json);

        if (!parsed.success) {
            throw new Error(
                `${method} ${path} returned an unexpected response:\n${z.prettifyError(parsed.error)}`
            );
        }

        return parsed.data;
    }

    private send(
        method: 'GET' | 'POST' | 'PATCH',
        path: string,
        body?: unknown,
        headers: Record<string, string> = {}
    ): Promise<Response> {
        return fetchWithTimeout(`${this.baseUrl}${path}`, 30_000, {
            method,
            headers: { ...this.authHeaders, ...headers },
            body: body !== undefined ? JSON.stringify(body) : undefined,
        });
    }

    async createConnection(params: ConnectionParams): Promise<string> {
        const connectionId = randomBytes(16).toString('hex');

        await this.request(
            'POST',
            `${MIGRATION_PREFIX}/create-new-connection`,
            {
                connectionId,
                connectionName: params.connectionName,
                profileName: params.profileName,
                gatewayName: params.gatewayName,
                credentialFields: params.credentials,
            }
        );

        await this.selectConnection(connectionId);

        return connectionId;
    }

    private async selectConnection(connectionId: string): Promise<void> {
        const settings = await this.request<{ data: Array<{ id: string }> }>(
            'POST',
            '/api/search/swag-migration-general-setting',
            { limit: 1 }
        );

        const settingId = settings.data[0]?.id;

        if (!settingId) {
            throw new Error('No migration general setting found');
        }

        await this.request(
            'PATCH',
            `/api/swag-migration-general-setting/${settingId}`,
            { selectedConnectionId: connectionId }
        );
    }

    async checkConnection(connectionId: string): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/check-connection`, {
            connectionId,
        });
    }

    async getDataSelections(connectionId: string): Promise<DataSelection[]> {
        return this.request<DataSelection[]>(
            'GET',
            `${MIGRATION_PREFIX}/data-selection?connectionId=${connectionId}`
        );
    }

    async generatePremapping(
        dataSelectionIds: string[]
    ): Promise<PremappingItem[]> {
        return this.request<PremappingItem[]>(
            'POST',
            `${MIGRATION_PREFIX}/generate-premapping`,
            { dataSelectionIds }
        );
    }

    async writePremapping(premapping: PremappingItem[]): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/write-premapping`, {
            premapping,
        });
    }

    async startMigration(dataSelectionNames: string[]): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/start-migration`, {
            dataSelectionNames,
        });
    }

    async getLatestRunId(): Promise<string | null> {
        const result = await this.request<{ data: Array<{ id: string }> }>(
            'POST',
            '/api/search/swag-migration-run',
            {
                limit: 1,
                sort: [{ field: 'createdAt', order: 'DESC' }],
            }
        );

        return result.data[0]?.id ?? null;
    }

    async getRun(runId: string): Promise<MigrationRun> {
        const result = await this.request(
            'GET',
            `/api/swag-migration-run/${runId}`,
            undefined,
            runResponseSchema
        );

        return result.data;
    }

    async approveFinished(): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/approve-finished`);
    }

    async resumeAfterFixes(): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/resume-after-fixes`);
    }

    async countEntities(entity: string): Promise<number> {
        const result = await this.request(
            'POST',
            `/api/search/${entity.replaceAll('_', '-')}`,
            {
                limit: 1,
                'total-count-mode': 1,
                includes: { [entity]: ['id'] },
            },
            countResponseSchema
        );

        return result.total;
    }

    async searchOne(
        entity: string,
        field: string,
        value: string,
        associations: string[],
        languageId?: string
    ): Promise<unknown> {
        const languageHeaders: Record<string, string> = languageId
            ? { 'sw-language-id': languageId, 'sw-inheritance': '1' }
            : {};
        const result = await this.request(
            'POST',
            `/api/search/${entity.replaceAll('_', '-')}`,
            {
                limit: 1,
                filter: [{ type: 'equals', field, value }],
                associations: nestAssociations(associations),
            },
            searchOneResponseSchema,
            languageHeaders
        );

        return result.data[0] ?? null;
    }

    async findLanguageId(localeCode: string): Promise<string> {
        const language = await this.searchOne(
            'language',
            'locale.code',
            localeCode,
            []
        );

        if (language === null) {
            throw new Error(`Language ${localeCode} not found in the target`);
        }

        return languageSchema.parse(language).id;
    }

    async getLogs(runId: string): Promise<MigrationLog[]> {
        const logs: MigrationLog[] = [];

        for (let page = 1; ; page += 1) {
            const result = await this.request(
                'POST',
                '/api/search/swag-migration-logging',
                {
                    page,
                    limit: LOG_PAGE_SIZE,
                    filter: [{ type: 'equals', field: 'runId', value: runId }],
                    sort: [{ field: 'autoIncrement', order: 'ASC' }],
                    includes: {
                        swag_migration_logging: [
                            'id',
                            'runId',
                            'level',
                            'code',
                            'entityName',
                            'fieldName',
                            'sourceData',
                            'exceptionMessage',
                        ],
                    },
                },
                logsResponseSchema
            );

            logs.push(...result.data);

            if (result.data.length < LOG_PAGE_SIZE) {
                return logs;
            }
        }
    }
}

export function nestAssociations(paths: string[]): AssociationCriteria {
    const root: AssociationCriteria = {};

    for (const path of paths) {
        let level = root;

        for (const name of path.split('.')) {
            level[name] ??= { associations: {} };
            level = level[name].associations;
        }
    }

    return root;
}
