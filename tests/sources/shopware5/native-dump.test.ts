import { describe, expect, test } from 'bun:test';
import { type Column, diffSchemas } from 'src/sources/shopware5/native-dump.ts';

function column(table: string, name: string, defaultSql = 'NULL'): Column {
    return { table, name, defaultSql };
}

describe('diffSchemas', () => {
    test('copies the columns both schemas have', () => {
        const fixture = [
            column('s_order', 'id'),
            column('s_order', 'invoice_shipping_tax_rate'),
            column('s_order', 'ordernumber'),
        ];
        const native = [
            column('s_order', 'id'),
            column('s_order', 'ordernumber'),
        ];

        expect(diffSchemas(fixture, native).copies).toEqual([
            { table: 's_order', columns: ['id', 'ordernumber'] },
        ]);
    });

    test('reports fixture columns the native table lacks', () => {
        const fixture = [
            column('s_order', 'id'),
            column('s_order', 'changed', "'CURRENT_TIMESTAMP'"),
        ];
        const native = [column('s_order', 'id')];

        expect(diffSchemas(fixture, native).droppedColumns).toEqual([
            column('s_order', 'changed', "'CURRENT_TIMESTAMP'"),
        ]);
    });

    test('matches column names case insensitively and keeps the native name', () => {
        const fixture = [column('s_order_documents', 'id')];
        const native = [column('s_order_documents', 'ID')];

        const diff = diffSchemas(fixture, native);

        expect(diff.copies).toEqual([
            { table: 's_order_documents', columns: ['ID'] },
        ]);
        expect(diff.droppedColumns).toEqual([]);
    });

    test('skips fixture tables the native schema lacks', () => {
        const fixture = [
            column('s_sitemap_custom', 'id'),
            column('s_articles', 'id'),
        ];
        const native = [column('s_articles', 'id')];

        const diff = diffSchemas(fixture, native);

        expect(diff.skippedTables).toEqual(['s_sitemap_custom']);
        expect(diff.copies.map((copy) => copy.table)).toEqual(['s_articles']);
    });

    test('keeps the native content of snippets and schema versions', () => {
        const fixture = [
            column('s_core_snippets', 'id'),
            column('s_schema_version', 'version'),
            column('s_articles', 'id'),
        ];
        const native = [...fixture];

        expect(diffSchemas(fixture, native).copies).toEqual([
            { table: 's_articles', columns: ['id'] },
        ]);
    });

    test('does not report dropped columns of tables that keep their native content', () => {
        const fixture = [column('s_core_snippets', 'dirty')];
        const native = [column('s_core_snippets', 'id')];

        expect(diffSchemas(fixture, native).droppedColumns).toEqual([]);
    });
});
