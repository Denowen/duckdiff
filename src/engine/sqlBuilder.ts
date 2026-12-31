import { isNumericDuckDBType } from './arrowUtils.ts';
import type { ColumnSchema, DiffQueryOptions, FileFormat } from './types.ts';

export const ROW_INDEX_KEY = '__row_index__';
export const CHANGED_COLS_DELIM = '\x1f';

export function isPositionalKey(keyColumns: string[]): boolean {
  return keyColumns.length === 1 && keyColumns[0] === ROW_INDEX_KEY;
}

export function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

export function quoteLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function buildReadFileSql(
  virtualPath: string,
  format: FileFormat,
  sampleLimit?: number,
): string {
  const pathLit = quoteLiteral(virtualPath);
  let baseQuery: string;
  switch (format) {
    case 'parquet':
      baseQuery = `SELECT * FROM read_parquet(${pathLit})`;
      break;
    case 'csv':
      baseQuery = `SELECT * FROM read_csv_auto(${pathLit})`;
      break;
    case 'tsv':
      baseQuery = `SELECT * FROM read_csv_auto(${pathLit}, delim='\\t')`;
      break;
    case 'jsonl':
      baseQuery = `SELECT * FROM read_json_auto(${pathLit}, format='newline_delimited')`;
      break;
    case 'json':
      baseQuery = `SELECT * FROM read_json_auto(${pathLit})`;
      break;
  }
  if (sampleLimit !== undefined && Number.isFinite(sampleLimit) && sampleLimit > 0) {
    return `${baseQuery} LIMIT ${Math.floor(sampleLimit)}`;
  }
  return baseQuery;
}

export interface SharedKeySpec {
  name: string;
  oldType: string;
  newType: string;
}

export interface DiffColumnSpec {
  name: string;
  oldType: string | null;
  newType: string | null;
}

export function canCompareDirectly(oldType: string, newType: string): boolean {
  if (oldType.trim().toUpperCase() === newType.trim().toUpperCase()) {
    return true;
  }
  return isNumericDuckDBType(oldType) && isNumericDuckDBType(newType);
}

export function buildJoinCondition(keys: SharedKeySpec[]): string {
  if (keys.length === 1 && keys[0]?.name === ROW_INDEX_KEY) {
    return `o.${quoteIdent(ROW_INDEX_KEY)} = n.${quoteIdent(ROW_INDEX_KEY)}`;
  }
  const parts = keys.map((key) => {
    const q = quoteIdent(key.name);
    if (canCompareDirectly(key.oldType, key.newType)) {
      return `o.${q} IS NOT DISTINCT FROM n.${q}`;
    }
    return `CAST(o.${q} AS VARCHAR) IS NOT DISTINCT FROM CAST(n.${q} AS VARCHAR)`;
  });
  // Tie-break duplicate keys so FULL OUTER JOIN never explodes combinatorially.
  parts.push('o.__dd_dup_idx = n.__dd_dup_idx');
  return parts.join(' AND ');
}

export function buildColumnDiffCondition(
  colName: string,
  oldType: string,
  newType: string,
  tolerance: number,
): string {
  const q = quoteIdent(colName);
  const bothNumeric = isNumericDuckDBType(oldType) && isNumericDuckDBType(newType);

  if (bothNumeric && tolerance > 0 && Number.isFinite(tolerance)) {
    const tol = Number(tolerance);
    return `((o.${q} IS NULL) != (n.${q} IS NULL) OR (o.${q} IS NOT NULL AND n.${q} IS NOT NULL AND ABS(CAST(o.${q} AS DOUBLE) - CAST(n.${q} AS DOUBLE)) > ${tol}))`;
  }

  if (canCompareDirectly(oldType, newType)) {
    return `(o.${q} IS DISTINCT FROM n.${q})`;
  }

  return `(CAST(o.${q} AS VARCHAR) IS DISTINCT FROM CAST(n.${q} AS VARCHAR))`;
}

export function oldColAlias(name: string): string {
  return `old__${name}`;
}

export function newColAlias(name: string): string {
  return `new__${name}`;
}

export interface BuildDiffSqlParams {
  oldSchema: ColumnSchema[];
  newSchema: ColumnSchema[];
  keyColumns: string[];
  numericTolerance: number;
}

export interface BuiltDiffSql {
  dropSql: string;
  createDiffAllViewSql: string;
  createDiffChangesTableSql: string;
  createFilterViewSql: string;
  sharedNonKeyColumns: SharedKeySpec[];
  allNonKeyColumns: DiffColumnSpec[];
}

export function buildDiffTablesSql(params: BuildDiffSqlParams): BuiltDiffSql {
  const { oldSchema, newSchema, keyColumns, numericTolerance } = params;
  const positional = isPositionalKey(keyColumns);
  const oldMap = new Map(oldSchema.map((c) => [c.name, c.type]));
  const newMap = new Map(newSchema.map((c) => [c.name, c.type]));
  const keySet = new Set(positional ? [] : keyColumns);

  const keySpecs: SharedKeySpec[] = positional
    ? [{ name: ROW_INDEX_KEY, oldType: 'BIGINT', newType: 'BIGINT' }]
    : keyColumns.map((name) => {
        const oldType = oldMap.get(name);
        const newType = newMap.get(name);
        if (!oldType || !newType) {
          throw new Error(`Key column "${name}" must exist in both datasets.`);
        }
        return { name, oldType, newType };
      });

  const sharedNonKeyColumns: SharedKeySpec[] = [];
  const allNonKeyColumns: DiffColumnSpec[] = [];

  for (const col of oldSchema) {
    if (keySet.has(col.name)) continue;
    const newType = newMap.get(col.name) ?? null;
    allNonKeyColumns.push({ name: col.name, oldType: col.type, newType });
    if (newType !== null) {
      sharedNonKeyColumns.push({ name: col.name, oldType: col.type, newType });
    }
  }
  for (const col of newSchema) {
    if (keySet.has(col.name) || oldMap.has(col.name)) continue;
    allNonKeyColumns.push({ name: col.name, oldType: null, newType: col.type });
  }

  const partitionExprs = positional
    ? ''
    : keyColumns.map((k) => quoteIdent(k)).join(', ');

  const diffConditions = sharedNonKeyColumns.map((col) => ({
    name: col.name,
    cond: buildColumnDiffCondition(col.name, col.oldType, col.newType, numericTolerance),
  }));

  const anyChangedExpr =
    diffConditions.length > 0 ? diffConditions.map((d) => d.cond).join(' OR ') : 'FALSE';

  // Use ASCII unit separator chr(31) so column names containing commas never break splitting.
  const changedColsExpr =
    diffConditions.length > 0
      ? `array_to_string(list_filter([${diffConditions
          .map((d) => `CASE WHEN ${d.cond} THEN ${quoteLiteral(d.name)} ELSE NULL END`)
          .join(', ')}], x -> x IS NOT NULL), chr(31))`
      : `''`;

  const statusExpr = `CASE
      WHEN o.__dd_present IS NULL THEN 'added'
      WHEN n.__dd_present IS NULL THEN 'removed'
      WHEN (${anyChangedExpr}) THEN 'modified'
      ELSE 'unchanged'
    END`;

  const changedColsSelectExpr = `CASE
      WHEN o.__dd_present IS NULL OR n.__dd_present IS NULL THEN ''
      ELSE ${changedColsExpr}
    END`;

  const joinCond = buildJoinCondition(keySpecs);

  const keySelects = keySpecs.map((k) => {
    const q = quoteIdent(k.name);
    if (canCompareDirectly(k.oldType, k.newType)) {
      return `COALESCE(n.${q}, o.${q}) AS ${q}`;
    }
    return `COALESCE(CAST(n.${q} AS VARCHAR), CAST(o.${q} AS VARCHAR)) AS ${q}`;
  });

  const nonKeySelects: string[] = [];
  for (const col of allNonKeyColumns) {
    const q = quoteIdent(col.name);
    const oldAlias = quoteIdent(oldColAlias(col.name));
    const newAlias = quoteIdent(newColAlias(col.name));
    nonKeySelects.push(col.oldType !== null ? `o.${q} AS ${oldAlias}` : `NULL AS ${oldAlias}`);
    nonKeySelects.push(col.newType !== null ? `n.${q} AS ${newAlias}` : `NULL AS ${newAlias}`);
  }

  const allSelects = [
    `${statusExpr} AS "__diff_status"`,
    `${changedColsSelectExpr} AS "__changed_cols"`,
    ...keySelects,
    ...nonKeySelects,
  ];

  const oKeyedSql = positional
    ? `SELECT *, 1 AS __dd_present, ROW_NUMBER() OVER () AS ${quoteIdent(ROW_INDEX_KEY)}, 1 AS __dd_dup_idx FROM old_data`
    : `SELECT *, 1 AS __dd_present, ROW_NUMBER() OVER (PARTITION BY ${partitionExprs}) AS __dd_dup_idx FROM old_data`;
  const nKeyedSql = positional
    ? `SELECT *, 1 AS __dd_present, ROW_NUMBER() OVER () AS ${quoteIdent(ROW_INDEX_KEY)}, 1 AS __dd_dup_idx FROM new_data`
    : `SELECT *, 1 AS __dd_present, ROW_NUMBER() OVER (PARTITION BY ${partitionExprs}) AS __dd_dup_idx FROM new_data`;

  const createDiffAllViewSql = `
CREATE OR REPLACE TEMP VIEW diff_all AS
WITH o_keyed AS (
  ${oKeyedSql}
),
n_keyed AS (
  ${nKeyedSql}
)
SELECT
  ${allSelects.join(',\n  ')}
FROM o_keyed o
FULL OUTER JOIN n_keyed n
  ON ${joinCond}`;

  const createDiffChangesTableSql = `
CREATE TEMP TABLE diff_changes AS
SELECT * FROM diff_all
WHERE "__diff_status" != 'unchanged'`;

  const filterViewCols: string[] = [
    '"__diff_status"',
    '"__changed_cols"',
    ...keySpecs.map((k) => quoteIdent(k.name)),
  ];
  for (const col of allNonKeyColumns) {
    const q = quoteIdent(col.name);
    const oldAlias = quoteIdent(oldColAlias(col.name));
    const newAlias = quoteIdent(newColAlias(col.name));
    filterViewCols.push(oldAlias);
    filterViewCols.push(newAlias);
    if (col.oldType !== null && col.newType !== null) {
      if (canCompareDirectly(col.oldType, col.newType)) {
        filterViewCols.push(`COALESCE(${newAlias}, ${oldAlias}) AS ${q}`);
      } else {
        filterViewCols.push(
          `COALESCE(CAST(${newAlias} AS VARCHAR), CAST(${oldAlias} AS VARCHAR)) AS ${q}`,
        );
      }
    } else if (col.newType !== null) {
      filterViewCols.push(`${newAlias} AS ${q}`);
    } else {
      filterViewCols.push(`${oldAlias} AS ${q}`);
    }
  }

  const createFilterViewSql = `
CREATE OR REPLACE TEMP VIEW diff_filter_view AS
SELECT
  ${filterViewCols.join(',\n  ')}
FROM diff_all`;

  const dropSql = [
    'DROP VIEW IF EXISTS diff_filter_view',
    'DROP TABLE IF EXISTS diff_changes',
    'DROP VIEW IF EXISTS diff_all',
  ].join(';\n');

  return {
    dropSql,
    createDiffAllViewSql,
    createDiffChangesTableSql,
    createFilterViewSql,
    sharedNonKeyColumns,
    allNonKeyColumns,
  };
}

export function buildDiffWhereClauses(options: Pick<DiffQueryOptions, 'statusFilter' | 'changedColumnFilter' | 'customWhereSql'>): string[] {
  const clauses: string[] = [];

  if (options.statusFilter === 'all_changes') {
    clauses.push(`"__diff_status" != 'unchanged'`);
  } else {
    clauses.push(`"__diff_status" = ${quoteLiteral(options.statusFilter)}`);
  }

  if (options.changedColumnFilter) {
    const colEsc = quoteLiteral(options.changedColumnFilter);
    clauses.push(`list_contains(string_split("__changed_cols", chr(31)), ${colEsc})`);
  }

  const custom = options.customWhereSql.trim();
  if (custom.length > 0) {
    clauses.push(`(${custom})`);
  }

  return clauses;
}

export function buildExportSql(
  outputPath: string,
  format: 'csv' | 'parquet',
  options: Pick<DiffQueryOptions, 'statusFilter' | 'changedColumnFilter' | 'customWhereSql'>,
  keyColumns: string[],
  nonKeyColumns: string[],
): string {
  const clauses = buildDiffWhereClauses(options);
  const whereSql = clauses.length > 0 ? ` WHERE ${clauses.join(' AND ')}` : '';
  const source =
    options.statusFilter === 'unchanged' || options.customWhereSql.trim().length > 0
      ? 'diff_filter_view'
      : 'diff_changes';
  const outLit = quoteLiteral(outputPath);

  const exportCols = [
    '"__diff_status"',
    `replace("__changed_cols", chr(31), ', ') AS "__changed_cols"`,
    ...keyColumns.map((k) => quoteIdent(k)),
    ...nonKeyColumns.flatMap((col) => [
      quoteIdent(oldColAlias(col)),
      quoteIdent(newColAlias(col)),
    ]),
  ];
  const selectSql = `SELECT ${exportCols.join(', ')} FROM ${source}${whereSql}`;

  if (format === 'parquet') {
    return `COPY (${selectSql}) TO ${outLit} (FORMAT PARQUET, COMPRESSION ZSTD)`;
  }
  return `COPY (${selectSql}) TO ${outLit} (HEADER, DELIMITER ',')`;
}
