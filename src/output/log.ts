import { formatDuration } from 'src/lib/utils.ts';

export const ANSI = {
    green: '\x1b[38;2;54;208;70m',
    red: '\x1b[38;2;226;38;42m',
    yellow: '\x1b[38;2;255;193;7m',
    cyan: '\x1b[38;2;0;188;212m',
    bold: '\x1b[1m',
    reset: '\x1b[0m',
} as const;

export const LogType = {
    Info: 'info',
    Done: 'done',
    Waiting: 'waiting',
    Error: 'error',
} as const;

export type LogType = (typeof LogType)[keyof typeof LogType];

const BOX_WIDTH = 64;
const HEARTBEAT_ATTEMPTS = 6;
const STEP_WIDTH = 40;
const COLUMN_GAP = '  ';
const STARTED_AT = Date.now();

export function log(
    message: string,
    type: LogType = LogType.Info,
    durationMs: number = elapsedSinceStart()
): void {
    if (type === LogType.Error) {
        process.stderr.write(`${ANSI.red}${message}${ANSI.reset}\n`);

        return;
    }

    process.stdout.write(`${formatMessage(message, type, durationMs)}\n`);
}

function formatMessage(
    message: string,
    type: LogType,
    durationMs: number
): string {
    if (type === LogType.Done) {
        return `  ${marker(true)} ${stepLine(message, durationMs)}`;
    }

    if (type === LogType.Waiting) {
        return `  ${ANSI.yellow}…${ANSI.reset} ${stepLine(message, durationMs)}`;
    }

    return message;
}

function stepLine(message: string, durationMs: number): string {
    const duration = formatDuration(durationMs);

    return `${message.padEnd(STEP_WIDTH)}${duration.padStart(7)}`;
}

export function heartbeat(message: string): (attempt: number) => void {
    return (attempt) => {
        if (attempt % HEARTBEAT_ATTEMPTS !== 0) {
            return;
        }

        log(message, LogType.Waiting);
    };
}

export function elapsedSinceStart(): number {
    return Date.now() - STARTED_AT;
}

export function marker(ok: boolean): string {
    return ok ? `${ANSI.green}✓${ANSI.reset}` : `${ANSI.red}✗${ANSI.reset}`;
}

export function printBox(lines: string[]): void {
    const inner = BOX_WIDTH - 4;
    const border = '─'.repeat(BOX_WIDTH - 2);
    const rows = lines.map((l) => `│  ${l.padEnd(inner)}│`);

    process.stdout.write(
        ['┌' + border + '┐', ...rows, '└' + border + '┘'].join('\n') + '\n'
    );
}

export function sectionHeader(title: string): string {
    return `\n${ANSI.bold}${ANSI.cyan}[ ${title} ]${ANSI.reset}`;
}

export function formatTable(
    rows: string[][],
    rightAlignedColumns: number[] = []
): string[] {
    const widths = columnWidths(rows);

    return rows.map((row) => formatRow(row, widths, rightAlignedColumns));
}

function formatRow(
    row: string[],
    widths: number[],
    rightAlignedColumns: number[]
): string {
    const cells = row.map((cell, column) =>
        alignCell(cell, widths[column], rightAlignedColumns.includes(column))
    );

    return cells.join(COLUMN_GAP).trimEnd();
}

function alignCell(cell: string, width: number, rightAligned: boolean): string {
    if (rightAligned) {
        return cell.padStart(width);
    }

    return cell.padEnd(width);
}

function columnWidths(rows: string[][]): number[] {
    const columnCount = Math.max(0, ...rows.map((row) => row.length));

    return Array.from({ length: columnCount }, (_, column) =>
        Math.max(...rows.map((row) => row[column].length))
    );
}
