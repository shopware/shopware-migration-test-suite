import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { writeFile, rm } from 'node:fs/promises';
import { $ } from 'bun';
import { dockerExec } from 'src/core/docker.ts';
import { retry, sleep, fetchWithTimeout, log } from 'src/lib/utils.ts';

export const TARGET_ADMIN_USER = 'admin';
export const TARGET_ADMIN_PASSWORD = 'shopware';

export async function waitForTargetApi(
    baseUrl: string,
    containerName: string
): Promise<void> {
    log('Waiting for target API...');

    await retry(
        async () => {
            const status =
                await $`docker inspect --format {{.State.Status}} ${containerName}`
                    .quiet()
                    .nothrow();

            if (status.stdout.toString().trim() !== 'running') {
                throw new Error(
                    `Target container exited unexpectedly (status: ${status.stdout.toString().trim()})`
                );
            }

            await fetchWithTimeout(`${baseUrl}/api/_info/version`, 5_000);
        },
        120,
        5_000,
        async (attempt, lastError) => {
            if (attempt % 6 === 0) {
                log(
                    `  target API still starting... (${attempt * 5}s) — ${lastError?.message ?? '?'}`
                );
            }
        }
    );

    log('Target API ready', 'success');
}

export async function waitForSourceReady(containerName: string): Promise<void> {
    log('Waiting for source to be ready...');

    await retry(
        async () => {
            const status =
                await $`docker inspect --format {{.State.Status}} ${containerName}`
                    .quiet()
                    .nothrow();

            if (status.stdout.toString().trim() !== 'running') {
                throw new Error(
                    `Source container exited unexpectedly (status: ${status.stdout.toString().trim()})`
                );
            }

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
                log(`  source still initializing... (${attempt * 5}s)`);
            }
        }
    );

    log('Source ready', 'success');
}

export async function waitForTargetConsole(
    containerName: string
): Promise<void> {
    log('Waiting for target console...');

    await retry(
        async () => {
            const result = await dockerExec(
                containerName,
                'cd /var/www/html && php bin/console about'
            );

            if (result.exitCode !== 0)
                throw new Error(`Console not ready: ${result.stderr}`);
        },
        30,
        5_000
    );

    log('Target console ready', 'success');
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
        log(`Installing plugin ${plugin.name}@${plugin.version}...`);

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

        log(`Plugin ${plugin.name} installed and active`, 'success');
    } finally {
        if (ownedZip) {
            await rm(zipPath, { force: true });
        }
    }
}

async function fetchPluginZip(name: string, version: string): Promise<string> {
    const url = `https://github.com/shopware/${name}/releases/download/${version}/${name}.zip`;

    log(`Fetching plugin zip from ${url}`);

    const response = await fetchWithTimeout(url, 60_000);

    if (!response.ok) {
        throw new Error(
            `Failed to fetch plugin zip (${response.status}): ${url}`
        );
    }

    const buffer = await response.arrayBuffer();
    const dest = join(tmpdir(), `${name}-${version}.zip`);
    await writeFile(dest, Buffer.from(buffer));

    return dest;
}

export async function startMessengerConsumer(
    containerName: string
): Promise<void> {
    log('Starting messenger consumer...');

    await dockerExec(
        containerName,
        'nohup php /var/www/html/bin/console messenger:consume async --time-limit=3600 > /tmp/messenger.log 2>&1 &'
    );

    await sleep(2_000);

    log('Messenger consumer started', 'success');
}
