import { describe, expect, it } from 'vitest';
import {
  buildColumnDiffCondition,
  buildDiffTablesSql,
  buildDiffWhereClauses,
  buildExportSql,
  buildJoinCondition,
  buildReadFileSql,
  quoteIdent,
  quoteLiteral,
} from '../src/engine/sqlBuilder.ts';

describe('sqlBuilder', () => {
  it('escapes identifiers and prevents quote injection', () => {
    expect(quoteIdent('order_id')).toBe('"order_id"');
    expect(quoteIdent('my "col" name')).toBe('"my ""col"" name"');
    expect(quoteIdent('id"; DROP TABLE users; --')).toBe('"id""; DROP TABLE users; --"');
  });

  it('escapes SQL string literals', () => {
    expect(quoteLiteral("O'Brien")).toBe("'O''Brien'");
    expect(quoteLiteral('simple')).toBe("'simple'");
  });

  it('builds read SQL for all supported formats and optional sample limit', () => {
    expect(buildReadFileSql('old_1.parquet', 'parquet')).toBe(
      "SELECT * FROM read_parquet('old_1.parquet')",
    );
    expect(buildReadFileSql('old_1.csv', 'csv')).toBe(
      "SELECT * FROM read_csv_auto('old_1.csv')",
    );
    expect(buildReadFileSql('old_1.tsv', 'tsv')).toBe(
      "SELECT * FROM read_csv_auto('old_1.tsv', delim='\\t')",
    );
    expect(buildReadFileSql('old_1.jsonl', 'jsonl')).toBe(
      "SELECT * FROM read_json_auto('old_1.jsonl', format='newline_delimited')",
    );
    expect(buildReadFileSql('old_1.json', 'json')).toBe(
      "SELECT * FROM read_json_auto('old_1.json')",
    );
    expect(buildReadFileSql('big.parquet', 'parquet', 100_000)).toBe(
      "SELECT * FROM read_parquet('big.parquet') LIMIT 100000",
    );
  });

  it('builds exact, tolerance, and cross-type column diff conditions', () => {
    expect(buildColumnDiffCondition('status', 'VARCHAR', 'VARCHAR', 0)).toBe(
      '(o."status" IS DISTINCT FROM n."status")',
    );
    expect(buildColumnDiffCondition('total', 'DOUBLE', 'DOUBLE', 0.001)).toContain(
      'ABS(CAST(o."total" AS DOUBLE) - CAST(n."total" AS DOUBLE)) > 0.001',
    );
    expect(buildColumnDiffCondition('total', 'DOUBLE', 'DECIMAL(10,2)', 0.01)).toContain(
      '((o."total" IS NULL) != (n."total" IS NULL)',
    );
    expect(buildColumnDiffCondition('zip', 'BIGINT', 'VARCHAR', 0.01)).toBe(
      '(CAST(o."zip" AS VARCHAR) IS DISTINCT FROM CAST(n."zip" AS VARCHAR))',
    );
  });

  it('builds join condition with composite keys and duplicate tie-breaker', () => {
    const cond = buildJoinCondition([
      { name: 'tenant_id', oldType: 'BIGINT', newType: 'INTEGER' },
      { name: 'code', oldType: 'BIGINT', newType: 'VARCHAR' },
    ]);
    expect(cond).toContain('o."tenant_id" = n."tenant_id"');
    expect(cond).toContain('CAST(o."code" AS VARCHAR) = CAST(n."code" AS VARCHAR)');
    expect(cond).toContain('o.__dd_dup_idx = n.__dd_dup_idx');
  });

  it('builds diff view/table SQL for added, removed, and type-shifted columns', () => {
    const built = buildDiffTablesSql({
      oldSchema: [
        { name: 'id', type: 'VARCHAR' },
        { name: 'amount', type: 'DOUBLE' },
        { name: 'zip', type: 'BIGINT' },
        { name: 'legacy', type: 'VARCHAR' },
      ],
      newSchema: [
        { name: 'id', type: 'VARCHAR' },
        { name: 'amount', type: 'DOUBLE' },
        { name: 'zip', type: 'VARCHAR' },
        { name: 'channel', type: 'VARCHAR' },
      ],
      keyColumns: ['id'],
      numericTolerance: 0.001,
    });

    expect(built.sharedNonKeyColumns.map((c) => c.name)).toEqual(['amount', 'zip']);
    expect(built.allNonKeyColumns.map((c) => c.name)).toEqual([
      'amount',
      'zip',
      'legacy',
      'channel',
    ]);
    expect(built.createDiffAllViewSql).toContain('FULL OUTER JOIN n_keyed n');
    expect(built.createDiffAllViewSql).toContain('ROW_NUMBER() OVER (PARTITION BY "id")');
    expect(built.createDiffChangesTableSql).toContain('WHERE "__diff_status" != \'unchanged\'');
    expect(built.createFilterViewSql).toContain('diff_filter_view');
  });

  it('builds where clauses and export SQL cleanly', () => {
    const clauses = buildDiffWhereClauses({
      statusFilter: 'modified',
      changedColumnFilter: 'discount',
      customWhereSql: 'order_total > 100',
    });
    expect(clauses).toEqual([
      `"__diff_status" = 'modified'`,
      `list_contains(string_split("__changed_cols", ','), 'discount')`,
      '(order_total > 100)',
    ]);

    const pqSql = buildExportSql('out.parquet', 'parquet', {
      statusFilter: 'all_changes',
      changedColumnFilter: null,
      customWhereSql: '',
    });
    expect(pqSql).toBe(
      `COPY (SELECT * FROM diff_changes WHERE "__diff_status" != 'unchanged') TO 'out.parquet' (FORMAT PARQUET, COMPRESSION ZSTD)`,
    );

    const csvSql = buildExportSql('out.csv', 'csv', {
      statusFilter: 'unchanged',
      changedColumnFilter: null,
      customWhereSql: '',
    });
    expect(csvSql).toBe(
      `COPY (SELECT * FROM diff_filter_view WHERE "__diff_status" = 'unchanged') TO 'out.csv' (HEADER, DELIMITER ',')`,
    );
  });
});
