export function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function retry<T>(
    task: () => Promise<T>,
    attempts: number,
    delayMs: number,
    onRetry?: (attempt: number) => void
): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
        try {
            return await task();
        } catch (error) {
            if (attempt >= attempts) {
                throw error;
            }

            onRetry?.(attempt);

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

export function parseNameVersion(
    flag: string,
    raw: string | undefined
): { name: string; version: string } {
    if (!raw) {
        throw new Error(`Missing required flag: --${flag}`);
    }

    const separatorIndex = raw.indexOf(':');

    if (separatorIndex === -1) {
        throw new Error(
            `--${flag} must be in the form name:version, got: ${raw}`
        );
    }

    return {
        name: raw.slice(0, separatorIndex),
        version: raw.slice(separatorIndex + 1),
    };
}

export function formatDuration(ms: number): string {
    const s = Math.max(0, Math.round(ms / 1000));

    if (s < 60) {
        return `${s}s`;
    }

    return `${Math.floor(s / 60)}m ${s % 60}s`;
}
