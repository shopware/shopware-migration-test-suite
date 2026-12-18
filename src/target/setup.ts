import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { writeFile, rm } from 'node:fs/promises';
import { $ } from 'bun';
import { dockerExec } from 'src/core/docker.ts';
import { retry, sleep, fetchWithTimeout, log, ANSI } from 'src/lib/utils.ts';

export const TARGET_ADMIN_USER = 'admin';
export const TARGET_ADMIN_PASSWORD = 'shopware';

const LATEST_RELEASE = 'latest';

async function assertContainerRunning(
    containerName: string,
    label: string
): Promise<void> {
    const result =
        await $`docker inspect --format {{.State.Status}} ${containerName}`
            .quiet()
            .nothrow();

    const status = result.stdout.toString().trim();

    if (status !== 'running') {
        throw new Error(
            `${label} container exited unexpectedly (status: ${status})`
        );
    }
}

export async function waitForTargetApi(
    baseUrl: string,
    containerName: string
): Promise<void> {
    await retry(
        async () => {
            await assertContainerRunning(containerName, 'Target');
            await fetchWithTimeout(`${baseUrl}/api/_info/version`, 5_000);
        },
        120,
        5_000,
        (attempt) => {
            if (attempt % 6 === 0) {
                log(
                    `  ${ANSI.yellow}…${ANSI.reset} Target API starting... (${attempt * 5}s)`
                );
            }
        }
    );

    log(`  ${ANSI.green}✓${ANSI.reset} Target API ready`);
}

export async function waitForSourceReady(containerName: string): Promise<void> {
    await retry(
        async () => {
            await assertContainerRunning(containerName, 'Source');

            const result =
                await $`docker exec ${containerName} test -f /tmp/source-ready`
                    .quiet()
                    .nothrow();

            if ((result.exitCode ?? 1) !== 0) {
                throw new Error('Source not ready');
            }
        },
        120,
        5_000,
        (attempt) => {
            if (attempt % 6 === 0) {
                log(`  Source initializing... (${attempt * 5}s)`);
            }
        }
    );

    log(`  ${ANSI.green}✓${ANSI.reset} Source ready`);
}

export async function waitForTargetConsole(
    containerName: string
): Promise<void> {
    await retry(
        async () => {
            const result = await dockerExec(
                containerName,
                'cd /var/www/html && php bin/console about'
            );

            if (result.exitCode !== 0) {
                throw new Error(`Console not ready: ${result.stderr}`);
            }
        },
        30,
        5_000
    );
}

export interface PluginConfig {
    name: string;
    version: string;
    localPath?: string;
}

export async function installPlugin(
    containerName: string,
    plugin: PluginConfig
): Promise<void> {
    const zipPath =
        plugin.localPath ?? (await fetchPluginZip(plugin.name, plugin.version));

    const ownedZip = !plugin.localPath;

    try {
        const containerZipPath = `/tmp/${plugin.name}-${plugin.version}.zip`;

        const cpResult =
            await $`docker cp ${zipPath} ${containerName}:${containerZipPath}`
                .quiet()
                .nothrow();

        if (cpResult.exitCode !== 0) {
            throw new Error(`docker cp failed: ${cpResult.stderr.toString()}`);
        }

        const unzipResult = await dockerExec(
            containerName,
            `cd /var/www/html && unzip -o ${containerZipPath} -d custom/plugins/`
        );

        if (unzipResult.exitCode !== 0) {
            throw new Error(`Unzip failed: ${unzipResult.stderr}`);
        }

        const installResult = await dockerExec(
            containerName,
            `cd /var/www/html && php bin/console plugin:refresh && php bin/console plugin:install --activate ${plugin.name}`
        );

        if (installResult.exitCode !== 0) {
            throw new Error(`Plugin install failed: ${installResult.stderr}`);
        }

        const cacheResult = await dockerExec(
            containerName,
            'cd /var/www/html && php bin/console cache:clear'
        );

        if (cacheResult.exitCode !== 0) {
            throw new Error(`Cache clear failed: ${cacheResult.stderr}`);
        }

        const verifyResult = await dockerExec(
            containerName,
            `cd /var/www/html && php bin/console plugin:list | grep -w ${plugin.name}`
        );

        if (verifyResult.exitCode !== 0) {
            throw new Error(
                `Plugin ${plugin.name} not found after installation`
            );
        }

        log(
            `  ${ANSI.green}✓${ANSI.reset} Installed ${plugin.name} ${plugin.version}`
        );
    } finally {
        if (ownedZip) {
            await rm(zipPath, { force: true });
        }
    }
}

async function fetchPluginZip(name: string, version: string): Promise<string> {
    const release =
        version === LATEST_RELEASE ? 'latest/download' : `download/${version}`;

    const url = `https://github.com/shopware/${name}/releases/${release}/${name}.zip`;

    log(`  ${ANSI.yellow}…${ANSI.reset} Fetching plugin zip`);

    const response = await fetchWithTimeout(url, 60_000);

    if (!response.ok) {
        throw new Error(
            `Failed to fetch plugin zip (${response.status}): ${url}`
        );
    }

    const buffer = await response.arrayBuffer();
    const dest = join(tmpdir(), `${name}-${version}-${randomUUID()}.zip`);

    await writeFile(dest, Buffer.from(buffer));

    return dest;
}

export async function startMessengerConsumer(
    containerName: string
): Promise<void> {
    await dockerExec(
        containerName,
        'nohup php /var/www/html/bin/console messenger:consume async --time-limit=3600 > /proc/1/fd/1 2>&1 &'
    );

    await sleep(2_000);
}
