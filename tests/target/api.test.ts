import { afterAll, describe, expect, test } from 'bun:test';
import { TargetAdminApiClient } from 'src/target/api.ts';

const TOTAL_LOGS = 1_203;

const requestedPages: number[] = [];
let logins = 0;
let tokenExpired = true;

const server = Bun.serve({
    port: 0,
    async fetch(request) {
        const path = new URL(request.url).pathname;

        if (path === '/api/oauth/token') {
            logins += 1;

            return Response.json({ access_token: `token-${logins}` });
        }

        if (path === '/api/swag-migration-run/run') {
            if (tokenExpired) {
                tokenExpired = false;

                return new Response(null, { status: 401 });
            }

            return Response.json({
                data: { id: 'run', step: 'writing', progress: null },
            });
        }

        const { page, limit } = (await request.json()) as {
            page: number;
            limit: number;
        };

        requestedPages.push(page);

        const start = (page - 1) * limit;
        const count = Math.max(0, Math.min(limit, TOTAL_LOGS - start));

        const data = Array.from({ length: count }, (_, index) => ({
            id: String(start + index),
            runId: 'run',
            level: 'info',
            code: 'CODE',
            entityName: null,
            exceptionMessage: null,
        }));

        return Response.json({ data });
    },
});

afterAll(() => {
    server.stop();
});

describe('TargetAdminApiClient.getLogs', () => {
    test('reads every page of the run logs', async () => {
        const client = new TargetAdminApiClient(
            `http://localhost:${server.port}`,
            'admin',
            'shopware'
        );

        await client.login();

        const logs = await client.getLogs('run');

        expect(logs).toHaveLength(TOTAL_LOGS);
        expect(new Set(logs.map((log) => log.id)).size).toBe(TOTAL_LOGS);
        expect(requestedPages).toEqual([1, 2, 3]);
    });
});

describe('TargetAdminApiClient.getRun', () => {
    test('logs in again once the token expired', async () => {
        const client = new TargetAdminApiClient(
            `http://localhost:${server.port}`,
            'admin',
            'shopware'
        );

        await client.login();

        const loginsBefore = logins;
        const run = await client.getRun('run');

        expect(run.step).toBe('writing');
        expect(logins).toBe(loginsBefore + 1);
    });
});
