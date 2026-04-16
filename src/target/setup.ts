import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { writeFile, rm } from 'node:fs/promises';
import { $ } from 'bun';
import { dockerExec } from 'src/core/docker.ts';
import { retry, sleep, fetchWithTimeout, debugLog } from 'src/core/utils.ts';

export const TARGET_ADMIN_USER = 'admin';
export const TARGET_ADMIN_PASSWORD = 'shopware';

export async function waitForTargetApi(baseUrl: string): Promise<void> {
    debugLog(`Waiting for target API at ${baseUrl}`);

    await retry(
        async () => {
            const res = await fetchWithTimeout(
                `${baseUrl}/api/_info/version`,
                5_000
            );

            if (!res.ok) throw new Error(`Not ready: ${res.status}`);
        },
        60,
        5_000
    );

    debugLog('Target API ready');
}

export async function waitForSourceReady(containerName: string): Promise<void> {
    debugLog(`Waiting for source container ${containerName}`);

    await retry(
        async () => {
            const result = await dockerExec(
                containerName,
                'test -f /tmp/source-ready'
            );

            if (result.exitCode !== 0) throw new Error('Source not ready');
        },
        120,
        5_000
    );

    debugLog('Source ready');
}

export async function waitForTargetConsole(
    containerName: string
): Promise<void> {
    debugLog(`Waiting for target console in ${containerName}`);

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

    debugLog('Target console ready');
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
        debugLog(`Installing plugin ${plugin.name}@${plugin.version}`);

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
            `cd /var/www/html && unzip -o ${containerZipPath} -d custom/plugins/ && rm ${containerZipPath}`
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

        debugLog(`Plugin ${plugin.name} installed and active`);
    } finally {
        if (ownedZip) {
            await rm(zipPath, { force: true });
        }
    }
}

async function fetchPluginZip(name: string, version: string): Promise<string> {
    const url = `https://github.com/shopware/${name}/releases/download/${version}/${name}-${version}.zip`;

    debugLog(`Fetching plugin zip from ${url}`);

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
    debugLog(`Starting messenger consumer in ${containerName}`);

    await dockerExec(
        containerName,
        'nohup php /var/www/html/bin/console messenger:consume async --time-limit=3600 > /tmp/messenger.log 2>&1 &'
    );

    // pause to confirm the process started
    await sleep(2_000);

    debugLog('Messenger consumer started');
}
