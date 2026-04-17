import { randomBytes } from 'node:crypto';
import { fetchWithTimeout, log } from 'src/lib/utils.ts';

const MIGRATION_PREFIX = '/api/_action/migration';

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

export interface MigrationState {
    step: string;
    progress: number;
    total: number;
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

        log('Logged in to target admin API', 'success');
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

        log(`Connection created: ${connectionId}`);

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

        log(`Connection ${connectionId} selected`);
    }

    async checkConnection(connectionId: string): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/check-connection`, {
            connectionId,
        });

        log('Connection credentials OK', 'success');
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

        log('Migration started', 'success');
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

    async getMigrationState(): Promise<MigrationState> {
        return this.request<MigrationState>(
            'GET',
            `${MIGRATION_PREFIX}/get-state`
        );
    }

    async approveFinished(): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/approve-finished`);

        log('Migration approved', 'success');
    }

    async resumeAfterFixes(): Promise<void> {
        await this.request('POST', `${MIGRATION_PREFIX}/resume-after-fixes`);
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
