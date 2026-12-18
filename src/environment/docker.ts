import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { $ } from 'bun';
import { log, LogType } from 'src/output/log.ts';

const PACKAGE_ROOT = join(import.meta.dir, '../..');

export interface ExecutionResult {
    exitCode: number;
    stdout: string;
    stderr: string;
}

export interface ComposeOptions {
    projectName: string;
    sourceContainerName: string;
    targetContainerName: string;
    sourceType: string;
    sourceBuildArgs: Record<string, string>;
    sourceEnvVars: Record<string, string>;
    targetVersion: string;
}

export async function writeComposeFile(
    options: ComposeOptions
): Promise<string> {
    const path = join(tmpdir(), `mts-${options.projectName}.json`);

    await writeFile(
        path,
        JSON.stringify({
            name: options.projectName,
            services: {
                source: {
                    build: {
                        context: PACKAGE_ROOT,
                        dockerfile: `src/sources/${options.sourceType}/Dockerfile`,
                        args: options.sourceBuildArgs,
                    },
                    container_name: options.sourceContainerName,
                    environment: options.sourceEnvVars,
                    ports: ['0:80'],
                },
                target: {
                    image: `dockware/shopware:${options.targetVersion}`,
                    container_name: options.targetContainerName,
                    ports: ['0:80'],
                },
            },
        })
    );

    return path;
}

export async function composeUp(
    composePath: string,
    projectName: string
): Promise<void> {
    const proc = Bun.spawn(
        [
            ...composeArgs(composePath, projectName),
            'up',
            '-d',
            '--force-recreate',
            '--build',
        ],
        { stdout: 'pipe', stderr: 'pipe' }
    );

    const [exitCode, stderr] = await Promise.all([
        proc.exited,
        new Response(proc.stderr).text(),
    ]);

    if (exitCode !== 0) {
        throw new Error(
            `docker compose up failed (exit ${exitCode})\n${stderr}`
        );
    }
}

export async function composeDown(
    composePath: string,
    projectName: string
): Promise<void> {
    const proc = Bun.spawn(
        [
            ...composeArgs(composePath, projectName),
            'down',
            '-v',
            '--rmi',
            'local',
            '--remove-orphans',
            '--timeout',
            '15',
        ],
        { stdout: 'ignore', stderr: 'pipe' }
    );

    const [exitCode, stderr] = await Promise.all([
        proc.exited,
        new Response(proc.stderr).text(),
    ]);

    if (exitCode !== 0) {
        log(
            `docker compose down failed (exit ${exitCode})\n${stderr}`,
            LogType.Error
        );
    }
}

export async function dockerExec(
    containerName: string,
    command: string
): Promise<ExecutionResult> {
    const result = await $`docker exec ${containerName} bash -c ${command}`
        .quiet()
        .nothrow();

    return {
        exitCode: result.exitCode,
        stdout: result.stdout.toString(),
        stderr: result.stderr.toString(),
    };
}

export async function getContainerPort(
    containerName: string,
    internalPort: number
): Promise<number> {
    const result = await $`docker port ${containerName} ${String(internalPort)}`
        .quiet()
        .nothrow();

    if (result.exitCode !== 0) {
        throw new Error(
            `Failed to get port for ${containerName}:${internalPort}`
        );
    }

    // Output format: "0.0.0.0:PORT" or ":::PORT"
    const port = result.stdout
        .toString()
        .trim()
        .match(/:(\d+)$/m)?.[1];

    if (!port) {
        throw new Error(`Unexpected docker port output: ${result.stdout}`);
    }

    return Number(port);
}

function composeArgs(composePath: string, projectName: string): string[] {
    return ['docker', 'compose', '-p', projectName, '-f', composePath];
}

export async function getContainerLogs(containerName: string): Promise<string> {
    const result = await $`docker logs ${containerName}`.quiet().nothrow();

    return result.stdout.toString() + result.stderr.toString();
}

export async function removeComposeFile(composePath: string): Promise<void> {
    await rm(composePath, { force: true });
}

export async function assertContainerRunning(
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
