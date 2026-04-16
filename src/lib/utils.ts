import { isDebugEnabled } from 'src/lib/env.ts';

export function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function retry<T>(
    task: () => Promise<T>,
    attempts: number,
    delayMs: number
): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
        try {
            return await task();
        } catch (error) {
            if (attempt >= attempts) {
                throw error;
            }

            await sleep(delayMs);
        }
    }
}

export async function fetchWithTimeout(
    url: string,
    timeoutMs: number,
    init?: RequestInit
): Promise<Response> {
    try {
        return await fetch(url, {
            ...init,
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch (error) {
        if (
            error instanceof Error &&
            (error.name === 'TimeoutError' || error.name === 'AbortError')
        ) {
            throw new Error(`Request to ${url} timed out after ${timeoutMs}ms`);
        }

        throw error;
    }
}

export function formatError(error: unknown): string {
    return error instanceof Error
        ? (error.stack ?? error.message)
        : String(error);
}

export function formatDuration(ms: number): string {
    const s = Math.max(0, Math.round(ms / 1000));

    return `${Math.floor(s / 60)}m ${s % 60}s`;
}

export function log(message: string): void {
    process.stdout.write(`${message}\n`);
}

export function errorLog(message: string): void {
    process.stderr.write(`${message}\n`);
}

export function debugLog(message: string): void {
    if (isDebugEnabled()) {
        process.stdout.write(`\x1b[95m[mts] ${message}\x1b[0m\n`);
    }
}
