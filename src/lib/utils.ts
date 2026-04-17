export function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function retry<T>(
    task: () => Promise<T>,
    attempts: number,
    delayMs: number,
    onRetry?: (attempt: number, lastError: Error) => void | Promise<void>
): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
        try {
            return await task();
        } catch (error) {
            if (attempt >= attempts) {
                throw error;
            }

            await onRetry?.(
                attempt,
                error instanceof Error ? error : new Error(String(error))
            );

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

const LOG_COLORS = {
    info: '\x1b[38;2;8;112;255m',
    error: '\x1b[38;2;226;38;42m',
    success: '\x1b[38;2;54;208;70m',
} as const;

export type LogType = keyof typeof LOG_COLORS;

export function log(message: string, type: LogType = 'info'): void {
    const stream = type === 'error' ? process.stderr : process.stdout;

    stream.write(`${LOG_COLORS[type]}${message}\x1b[0m\n`);
}
