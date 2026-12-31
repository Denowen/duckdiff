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
  ROW_INDEX_KEY,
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

  it('builds NULL-safe join condition with composite keys and duplicate tie-breaker', () => {
    const cond = buildJoinCondition([
      { name: 'tenant_id', oldType: 'BIGINT', newType: 'INTEGER' },
      { name: 'code', oldType: 'BIGINT', newType: 'VARCHAR' },
    ]);
    expect(cond).toContain('o."tenant_id" IS NOT DISTINCT FROM n."tenant_id"');
    expect(cond).toContain('CAST(o."code" AS VARCHAR) IS NOT DISTINCT FROM CAST(n."code" AS VARCHAR)');
    expect(cond).toContain('o.__dd_dup_idx = n.__dd_dup_idx');
  });

  it('uses chr(31) delimiter so column names containing commas work safely', () => {
    const built = buildDiffTablesSql({
      oldSchema: [
        { name: 'id', type: 'VARCHAR' },
        { name: 'Revenue, USD', type: 'DOUBLE' },
      ],
      newSchema: [
        { name: 'id', type: 'VARCHAR' },
        { name: 'Revenue, USD', type: 'DOUBLE' },
      ],
      keyColumns: ['id'],
      numericTolerance: 0,
    });
    expect(built.createDiffAllViewSql).toContain('chr(31)');
    expect(built.createDiffAllViewSql).toContain(`'Revenue, USD'`);

    const clauses = buildDiffWhereClauses({
      statusFilter: 'modified',
      changedColumnFilter: 'Revenue, USD',
      customWhereSql: '',
    });
    expect(clauses).toContain(`list_contains(string_split("__changed_cols", chr(31)), 'Revenue, USD')`);
  });

  it('supports positional row-index diff mode without a shared key column', () => {
    const built = buildDiffTablesSql({
      oldSchema: [{ name: 'a', type: 'VARCHAR' }],
      newSchema: [{ name: 'b', type: 'VARCHAR' }],
      keyColumns: [ROW_INDEX_KEY],
      numericTolerance: 0,
    });
    expect(built.allNonKeyColumns.map((c) => c.name)).toEqual(['a', 'b']);
    expect(built.createDiffAllViewSql).toContain(`ROW_NUMBER() OVER () AS "${ROW_INDEX_KEY}"`);
    expect(built.createDiffAllViewSql).toContain(`o."${ROW_INDEX_KEY}" = n."${ROW_INDEX_KEY}"`);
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

  it('builds consistent explicit export SQL for both diff_changes and diff_filter_view', () => {
    const pqSql = buildExportSql(
      'out.parquet',
      'parquet',
      {
        statusFilter: 'all_changes',
        changedColumnFilter: null,
        customWhereSql: '',
      },
      ['id'],
      ['amount'],
    );
    expect(pqSql).toBe(
      `COPY (SELECT "__diff_status", replace("__changed_cols", chr(31), ', ') AS "__changed_cols", "id", "old__amount", "new__amount" FROM diff_changes WHERE "__diff_status" != 'unchanged') TO 'out.parquet' (FORMAT PARQUET, COMPRESSION ZSTD)`,
    );

    const csvFilteredSql = buildExportSql(
      'out.csv',
      'csv',
      {
        statusFilter: 'modified',
        changedColumnFilter: null,
        customWhereSql: 'amount > 50',
      },
      ['id'],
      ['amount'],
    );
    expect(csvFilteredSql).toBe(
      `COPY (SELECT "__diff_status", replace("__changed_cols", chr(31), ', ') AS "__changed_cols", "id", "old__amount", "new__amount" FROM diff_filter_view WHERE "__diff_status" = 'modified' AND (amount > 50)) TO 'out.csv' (HEADER, DELIMITER ',')`,
    );
  });
});
