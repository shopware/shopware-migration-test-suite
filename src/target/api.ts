import { fetchWithTimeout, debugLog } from 'src/lib/utils.ts';

const MIGRATION_PREFIX = '/api/_action/migration-assistant';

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
    group: string;
    mapping: Array<{
        sourceId: string;
        description: string;
        destinationUuids: string[];
    }>;
    possibleEntities: Array<{
        previousIdentifier: string;
        description: string;
    }>;
}

export interface MigrationProgress {
    runId: string;
    status: string;
    finishedCount: number;
    entityCount: number;
}

export interface MigrationLog {
    id: string;
    runId: string;
    level: string;
    code: string;
    params: Record<string, unknown>;
    entity: string | null;
}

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

        debugLog('Logged in to target admin API');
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
        method: 'GET' | 'POST',
        path: string,
        body?: unknown
    ): Promise<T> {
        const response = await fetchWithTimeout(
            `${this.baseUrl}${path}`,
            30_000,
            {
                method,
                headers: this.authHeaders,
                body: body !== undefined ? JSON.stringify(body) : undefined,
            }
        );

        if (!response.ok) {
            const text = await response.text().catch(() => '');
            throw new Error(`${method} ${path} → ${response.status}: ${text}`);
        }

        const text = await response.text();

        return (text ? JSON.parse(text) : null) as T;
    }

    async createConnection(params: ConnectionParams): Promise<string> {
        const data = await this.request<{ id: string }>(
            'POST',
            `${MIGRATION_PREFIX}/connection/create`,
            params
        );

        debugLog(`Connection created: ${data.id}`);

        return data.id;
    }

    async checkConnection(connectionId: string): Promise<void> {
        await this.request(
            'POST',
            `${MIGRATION_PREFIX}/connection/check-credentials`,
            {
                connectionId,
            }
        );

        debugLog('Connection credentials OK');
    }

    async getDataSelections(connectionId: string): Promise<DataSelection[]> {
        return this.request<DataSelection[]>(
            'GET',
            `${MIGRATION_PREFIX}/data-selection?connectionId=${connectionId}`
        );
    }

    async generatePremapping(runId: string): Promise<PremappingItem[]> {
        return this.request<PremappingItem[]>(
            'POST',
            `${MIGRATION_PREFIX}/generate-premapping`,
            {
                runId,
            }
        );
    }

    async writePremapping(
        runId: string,
        premapping: PremappingItem[]
    ): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/write-premapping`, {
            runId,
            premapping,
        });
    }

    async startMigration(
        connectionId: string,
        dataSelectionIds: string[]
    ): Promise<string> {
        const data = await this.request<{ runId: string }>(
            'POST',
            `${MIGRATION_PREFIX}/process/start`,
            { connectionId, dataSelection: dataSelectionIds }
        );

        debugLog(`Migration started: run ${data.runId}`);

        return data.runId;
    }

    async getMigrationProgress(runId: string): Promise<MigrationProgress> {
        return this.request<MigrationProgress>(
            'GET',
            `${MIGRATION_PREFIX}/process/status?runId=${runId}`
        );
    }

    async finishMigration(runId: string): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/process/finish`, {
            runId,
        });

        debugLog('Migration approved/finished');
    }

    async getLogs(runId: string): Promise<MigrationLog[]> {
        const data = await this.request<{ data: MigrationLog[] }>(
            'POST',
            '/api/search/swag-migration-logging',
            {
                filter: [{ type: 'equals', field: 'runId', value: runId }],
                limit: 500,
                sort: [{ field: 'createdAt', order: 'ASC' }],
            }
        );

        return data.data;
    }
}
