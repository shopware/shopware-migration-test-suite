import { $ } from 'bun';
import { retry } from 'src/lib/utils.ts';

const KEEP_NATIVE_TABLES = ['s_core_snippets', 's_schema_version'];
const COPY_SQL_MODE = 'STRICT_ALL_TABLES,NO_AUTO_VALUE_ON_ZERO';

export interface Column {
    table: string;
    name: string;
    defaultSql: string;
}

export interface TableCopy {
    table: string;
    columns: string[];
}

export interface SchemaDiff {
    copies: TableCopy[];
    skippedTables: string[];
    droppedColumns: Column[];
}

export function diffSchemas(fixture: Column[], native: Column[]): SchemaDiff {
    const nativeTables = groupByTable(native);
    const fixtureTables = groupByTable(fixture);
    const copiedTables = [...fixtureTables.keys()].filter(
        (table) =>
            nativeTables.has(table) && !KEEP_NATIVE_TABLES.includes(table)
    );

    return {
        copies: copiedTables.map((table) => ({
            table,
            columns: sharedColumns(
                fixtureTables.get(table) ?? [],
                nativeTables.get(table) ?? []
            ),
        })),
        skippedTables: [...fixtureTables.keys()].filter(
            (table) => !nativeTables.has(table)
        ),
        droppedColumns: copiedTables.flatMap((table) =>
            missingColumns(
                fixtureTables.get(table) ?? [],
                nativeTables.get(table) ?? []
            )
        ),
    };
}

export async function generateNativeDump(
    release: string,
    sourceDumpPath: string,
    targetDumpPath: string
): Promise<string[]> {
    const container = `mts-fixture-${release}`;

    await $`docker run -d --name ${container} dockware/dev:${release}`.quiet();

    try {
        await retry(
            () =>
                query(container, 'SELECT 1 FROM shopware.s_core_shops LIMIT 1'),
            60,
            5_000
        );

        await query(container, 'CREATE DATABASE fixture');
        await $`docker exec -i ${container} mysql -uroot -proot fixture < ${Bun.file(sourceDumpPath)}`.quiet();

        const fixtureColumns = await readColumns(container, 'fixture');
        const nativeColumns = await readColumns(container, 'shopware');
        const diff = diffSchemas(fixtureColumns, nativeColumns);
        const droppedData = await countDroppedData(container, diff);

        await query(container, copySql(diff.copies));
        await $`docker exec ${container} mysqldump -uroot -proot --skip-extended-insert --skip-dump-date --skip-comments shopware > ${Bun.file(targetDumpPath)}`.quiet();

        return droppedData;
    } finally {
        await $`docker rm -f ${container}`.quiet().nothrow();
    }
}

function groupByTable(columns: Column[]): Map<string, Column[]> {
    const tables = new Map<string, Column[]>();

    for (const column of columns) {
        const tableColumns = tables.get(column.table) ?? [];

        tables.set(column.table, [...tableColumns, column]);
    }

    return tables;
}

function sharedColumns(fixture: Column[], native: Column[]): string[] {
    const fixtureNames = new Set(
        fixture.map((column) => column.name.toLowerCase())
    );

    return native
        .filter((column) => fixtureNames.has(column.name.toLowerCase()))
        .map((column) => column.name);
}

function missingColumns(fixture: Column[], native: Column[]): Column[] {
    const nativeNames = new Set(
        native.map((column) => column.name.toLowerCase())
    );

    return fixture.filter(
        (column) => !nativeNames.has(column.name.toLowerCase())
    );
}

async function query(container: string, sql: string): Promise<string> {
    const result =
        await $`docker exec -i ${container} mysql -uroot -proot -N -B < ${new Response(sql)}`.quiet();

    return result.stdout.toString();
}

async function readColumns(
    container: string,
    schema: string
): Promise<Column[]> {
    const rows = await query(
        container,
        `SELECT TABLE_NAME, COLUMN_NAME, IFNULL(QUOTE(COLUMN_DEFAULT), 'NULL')
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = '${schema}'
        ORDER BY TABLE_NAME, ORDINAL_POSITION`
    );

    return rows
        .trim()
        .split('\n')
        .map((row) => {
            const [table = '', name = '', defaultSql = 'NULL'] =
                row.split('\t');

            return { table, name, defaultSql };
        });
}

async function countDroppedData(
    container: string,
    diff: SchemaDiff
): Promise<string[]> {
    const counts = [
        ...diff.skippedTables.map(
            (table) =>
                `SELECT 'skipped table ${table}', COUNT(*) FROM fixture.\`${table}\``
        ),
        ...diff.droppedColumns.map(
            (column) =>
                `SELECT 'dropped column ${column.table}.${column.name}', COUNT(*) FROM fixture.\`${column.table}\` WHERE NOT (\`${column.name}\` <=> ${column.defaultSql})`
        ),
    ];

    if (counts.length === 0) {
        return [];
    }

    const rows = await query(container, counts.join('\nUNION ALL\n'));

    return rows
        .trim()
        .split('\n')
        .map((row) => row.split('\t'))
        .filter(([, count]) => count !== '0')
        .map(
            ([label, count]) =>
                `${label}: ${count} ${count === '1' ? 'row' : 'rows'}`
        );
}

function copySql(copies: TableCopy[]): string {
    const statements = copies.map(({ table, columns }) => {
        const columnList = columns.map((column) => `\`${column}\``).join(', ');

        return `TRUNCATE shopware.\`${table}\`;\nINSERT INTO shopware.\`${table}\` (${columnList}) SELECT ${columnList} FROM fixture.\`${table}\`;`;
    });

    return [
        `SET SESSION sql_mode = '${COPY_SQL_MODE}';`,
        'SET foreign_key_checks = 0;',
        ...statements,
    ].join('\n');
}
