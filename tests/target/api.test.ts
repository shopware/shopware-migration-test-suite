import { describe, expect, test } from 'bun:test';
import { nestAssociations, TargetAdminApiClient } from 'src/target/api.ts';
import { migrationLog } from '../helpers.ts';

const TOTAL_LOGS = 1_203;

async function withTarget(
    respond: (request: Request) => Response | Promise<Response>,
    use: (client: TargetAdminApiClient) => Promise<void>
): Promise<void> {
    const target = Bun.serve({
        port: 0,
        fetch(request) {
            if (new URL(request.url).pathname === '/api/oauth/token') {
                return Response.json({ access_token: 'token' });
            }

            return respond(request);
        },
    });
    const client = new TargetAdminApiClient(
        `http://localhost:${target.port}`,
        'admin',
        'shopware'
    );

    try {
        await client.login();
        await use(client);
    } finally {
        target.stop();
    }
}

describe('TargetAdminApiClient.getLogs', () => {
    test('reads every page of the run logs', async () => {
        const pages: number[] = [];

        await withTarget(
            async (request) => {
                const { page, limit } = (await request.json()) as {
                    page: number;
                    limit: number;
                };
                const start = (page - 1) * limit;
                const count = Math.max(0, Math.min(limit, TOTAL_LOGS - start));

                pages.push(page);

                return Response.json({
                    data: Array.from({ length: count }, (_, index) =>
                        migrationLog('CODE', null, 'info', {
                            id: String(start + index),
                        })
                    ),
                });
            },
            async (client) => {
                const logs = await client.getLogs('run');

                expect(new Set(logs.map((log) => log.id)).size).toBe(
                    TOTAL_LOGS
                );
                expect(pages).toEqual([1, 2, 3]);
            }
        );
    });
});

describe('TargetAdminApiClient.getRun', () => {
    test('logs in again once the token expired', async () => {
        let runRequests = 0;

        await withTarget(
            () => {
                runRequests += 1;

                if (runRequests === 1) {
                    return new Response(null, { status: 401 });
                }

                return Response.json({
                    data: { id: 'run', step: 'writing', progress: null },
                });
            },
            async (client) => {
                const run = await client.getRun('run');

                expect(run.step).toBe('writing');
            }
        );
    });
});

describe('TargetAdminApiClient.searchOne', () => {
    test('reads the record in the given language with inheritance', async () => {
        let headers = new Headers();

        await withTarget(
            (request) => {
                headers = request.headers;

                return Response.json({ data: [{ id: 'product' }] });
            },
            async (client) => {
                await client.searchOne(
                    'product',
                    'productNumber',
                    'SW10005',
                    [],
                    'language-id'
                );
            }
        );

        expect(headers.get('sw-language-id')).toBe('language-id');
        expect(headers.get('sw-inheritance')).toBe('1');
    });
});

describe('TargetAdminApiClient response validation', () => {
    test('names a missing run step', async () => {
        await withTarget(
            () =>
                Response.json({
                    data: { id: 'run', status: 'writing', progress: null },
                }),
            async (client) => {
                await expect(client.getRun('run')).rejects.toThrow('data.step');
            }
        );
    });

    test('names a renamed log level', async () => {
        const log = {
            ...migrationLog('CODE', null, 'error'),
            level: undefined,
            severity: 'error',
        };

        await withTarget(
            () => Response.json({ data: [log] }),
            async (client) => {
                await expect(client.getLogs('run')).rejects.toThrow(
                    'data[0].level'
                );
            }
        );
    });

    test('names a missing entity total', async () => {
        await withTarget(
            () => Response.json({ data: [] }),
            async (client) => {
                await expect(client.countEntities('product')).rejects.toThrow(
                    'total'
                );
            }
        );
    });
});

describe('nestAssociations', () => {
    test('nests dot paths and merges shared parents', () => {
        expect(
            nestAssociations([
                'lineItems',
                'deliveries.shippingMethod',
                'deliveries.shippingOrderAddress.country',
            ])
        ).toEqual({
            lineItems: { associations: {} },
            deliveries: {
                associations: {
                    shippingMethod: { associations: {} },
                    shippingOrderAddress: {
                        associations: { country: { associations: {} } },
                    },
                },
            },
        });
    });
});
