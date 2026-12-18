export const ANSI = {
    green: '\x1b[38;2;54;208;70m',
    red: '\x1b[38;2;226;38;42m',
    yellow: '\x1b[38;2;255;193;7m',
    cyan: '\x1b[38;2;0;188;212m',
    bold: '\x1b[1m',
    reset: '\x1b[0m',
} as const;

const LOG_COLORS = {
    error: ANSI.red,
    neutral: '',
} as const;

export type LogType = keyof typeof LOG_COLORS;

const BOX_WIDTH = 64;
const STEP_WIDTH = 40;
const COLUMN_GAP = '  ';
const STARTED_AT = Date.now();

export function log(message: string, type: LogType = 'neutral'): void {
    const stream = type === 'error' ? process.stderr : process.stdout;

    stream.write(`${LOG_COLORS[type]}${message}${ANSI.reset}\n`);
}

export function printBox(lines: string[]): void {
    const inner = BOX_WIDTH - 4;
    const border = '─'.repeat(BOX_WIDTH - 2);
    const rows = lines.map((l) => `│  ${l.padEnd(inner)}│`);

    process.stdout.write(
        ['┌' + border + '┐', ...rows, '└' + border + '┘'].join('\n') + '\n'
    );
}

export function elapsedSinceStart(): number {
    return Date.now() - STARTED_AT;
}

export function marker(ok: boolean): string {
    return ok ? `${ANSI.green}✓${ANSI.reset}` : `${ANSI.red}✗${ANSI.reset}`;
}

export function logDone(
    message: string,
    durationMs: number = elapsedSinceStart()
): void {
    log(`  ${marker(true)} ${stepLine(message, durationMs)}`);
}

export function logWaiting(message: string): void {
    log(
        `  ${ANSI.yellow}…${ANSI.reset} ${stepLine(message, elapsedSinceStart())}`
    );
}

function stepLine(message: string, durationMs: number): string {
    const duration = formatDuration(durationMs);

    return `${message.padEnd(STEP_WIDTH)}${duration.padStart(7)}`;
}

export function formatTable(
    rows: string[][],
    rightAlignedColumns: number[] = []
): string[] {
    const widths = columnWidths(rows);

    return rows.map((row) =>
        row
            .map((cell, column) =>
                rightAlignedColumns.includes(column)
                    ? cell.padStart(widths[column])
                    : cell.padEnd(widths[column])
            )
            .join(COLUMN_GAP)
            .trimEnd()
    );
}

function columnWidths(rows: string[][]): number[] {
    const columnCount = Math.max(0, ...rows.map((row) => row.length));

    return Array.from({ length: columnCount }, (_, column) =>
        Math.max(...rows.map((row) => row[column].length))
    );
}

export function sectionHeader(title: string): string {
    return `\n${ANSI.bold}${ANSI.cyan}[ ${title} ]${ANSI.reset}`;
}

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
