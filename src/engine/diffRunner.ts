import * as duckdb from '@duckdb/duckdb-wasm';
import { formatCellValue, parseOptionalNumber } from './arrowUtils.ts';
import { getDuckDB } from './duckdbClient.ts';
import {
  buildProfileDiffs,
  describeRelation,
  detectKeyCandidates,
  generateSchemaAlerts,
  summarizeRelation,
} from './profiler.ts';
import {
  buildDiffTablesSql,
  buildDiffWhereClauses,
  buildExportSql,
  buildReadFileSql,
  CHANGED_COLS_DELIM,
  isPositionalKey,
  newColAlias,
  oldColAlias,
  quoteIdent,
  quoteLiteral,
} from './sqlBuilder.ts';
import type {
  ColumnProfileDiff,
  ColumnSchema,
  ColumnStats,
  DatasetMeta,
  DiffPageResult,
  DiffQueryOptions,
  DiffRow,
  DiffRunResult,
  DiffStatus,
  FileFormat,
  LoadedComparison,
} from './types.ts';
import { getVirtualExtension, SAMPLE_ROW_LIMIT } from '../utils/fileFormat.ts';

function tableToRecords(table: {
  toArray: () => Array<{ toJSON: () => Record<string, unknown> }>;
}): Record<string, unknown>[] {
  return table.toArray().map((row) => row.toJSON());
}

export class DiffRunner {
  private runId = 0;
  private activeVirtualFiles: string[] = [];
  private oldStatsCache: ColumnStats[] = [];
  private newStatsCache: ColumnStats[] = [];
  private lastNonKeyColumns: string[] = [];
  private lastSharedNonKeyColumns: string[] = [];

  private async cleanupPreviousFiles(
    db: duckdb.AsyncDuckDB,
    conn: duckdb.AsyncDuckDBConnection,
  ): Promise<void> {
    const dropStatements = [
      'DROP VIEW IF EXISTS diff_filter_view',
      'DROP TABLE IF EXISTS diff_changes',
      'DROP VIEW IF EXISTS diff_all',
      'DROP VIEW IF EXISTS old_data',
      'DROP VIEW IF EXISTS new_data',
    ];
    for (const stmt of dropStatements) {
      try {
        await conn.query(stmt);
      } catch {
        // Ignore missing objects on cleanup.
      }
    }

    for (const virtualPath of this.activeVirtualFiles) {
      try {
        await db.dropFile(virtualPath);
      } catch {
        // Ignore if file already dropped.
      }
    }
    this.activeVirtualFiles = [];
  }

  async loadDatasets(
    oldFile: File,
    oldFormat: FileFormat,
    newFile: File,
    newFormat: FileFormat,
    sampleMode: boolean,
  ): Promise<{ comparison: LoadedComparison; duckdbVersion: string }> {
    const { db, conn, version } = await getDuckDB();
    await this.cleanupPreviousFiles(db, conn);

    this.runId += 1;
    const oldVirtualPath = `old_${this.runId}.${getVirtualExtension(oldFormat)}`;
    const newVirtualPath = `new_${this.runId}.${getVirtualExtension(newFormat)}`;

    await db.registerFileHandle(
      oldVirtualPath,
      oldFile,
      duckdb.DuckDBDataProtocol.BROWSER_FILEREADER,
      true,
    );
    await db.registerFileHandle(
      newVirtualPath,
      newFile,
      duckdb.DuckDBDataProtocol.BROWSER_FILEREADER,
      true,
    );
    this.activeVirtualFiles = [oldVirtualPath, newVirtualPath];

    const limit = sampleMode ? SAMPLE_ROW_LIMIT : undefined;
    const readOldSql = buildReadFileSql(oldVirtualPath, oldFormat, limit);
    const readNewSql = buildReadFileSql(newVirtualPath, newFormat, limit);

    await conn.query(`CREATE OR REPLACE TEMP VIEW old_data AS ${readOldSql}`);
    await conn.query(`CREATE OR REPLACE TEMP VIEW new_data AS ${readNewSql}`);

    const [oldCountRes, newCountRes, oldSchema, newSchema] = await Promise.all([
      conn.query('SELECT COUNT(*) AS cnt FROM old_data'),
      conn.query('SELECT COUNT(*) AS cnt FROM new_data'),
      describeRelation(conn, 'old_data'),
      describeRelation(conn, 'new_data'),
    ]);

    const oldRowCount = Math.round(
      parseOptionalNumber(tableToRecords(oldCountRes)[0]?.cnt) ?? 0,
    );
    const newRowCount = Math.round(
      parseOptionalNumber(tableToRecords(newCountRes)[0]?.cnt) ?? 0,
    );

    const [oldStats, newStats, keyCandidates] = await Promise.all([
      summarizeRelation(conn, 'old_data'),
      summarizeRelation(conn, 'new_data'),
      detectKeyCandidates(conn, oldSchema, newSchema, oldRowCount, newRowCount),
    ]);

    this.oldStatsCache = oldStats;
    this.newStatsCache = newStats;

    const profileDiffs = buildProfileDiffs(oldSchema, newSchema, oldStats, newStats);
    const alerts = generateSchemaAlerts(profileDiffs);

    const suggestedKeys = keyCandidates.length > 0 ? [keyCandidates[0]!.column] : [];

    const oldMeta: DatasetMeta = {
      file: oldFile,
      name: oldFile.name,
      format: oldFormat,
      sizeBytes: oldFile.size,
      rowCount: oldRowCount,
      columnCount: oldSchema.length,
      virtualPath: oldVirtualPath,
      sampled: sampleMode && oldRowCount >= SAMPLE_ROW_LIMIT,
    };

    const newMeta: DatasetMeta = {
      file: newFile,
      name: newFile.name,
      format: newFormat,
      sizeBytes: newFile.size,
      rowCount: newRowCount,
      columnCount: newSchema.length,
      virtualPath: newVirtualPath,
      sampled: sampleMode && newRowCount >= SAMPLE_ROW_LIMIT,
    };

    return {
      duckdbVersion: version,
      comparison: {
        oldMeta,
        newMeta,
        oldSchema,
        newSchema,
        profileDiffs,
        alerts,
        keyCandidates,
        suggestedKeys,
      },
    };
  }

  async runDiff(
    keyColumns: string[],
    numericTolerance: number,
    oldSchema: ColumnSchema[],
    newSchema: ColumnSchema[],
    totalOld: number,
    totalNew: number,
    sampleMode: boolean,
  ): Promise<DiffRunResult> {
    if (keyColumns.length === 0) {
      throw new Error('Select at least one key column to compute row diffs.');
    }

    const t0 = performance.now();
    const { conn } = await getDuckDB();

    const built = buildDiffTablesSql({
      oldSchema,
      newSchema,
      keyColumns,
      numericTolerance,
    });

    this.lastNonKeyColumns = built.allNonKeyColumns.map((c) => c.name);
    this.lastSharedNonKeyColumns = built.sharedNonKeyColumns.map((c) => c.name);

    await conn.query('DROP VIEW IF EXISTS diff_filter_view');
    await conn.query('DROP TABLE IF EXISTS diff_changes');
    await conn.query('DROP VIEW IF EXISTS diff_all');
    await conn.query(built.createDiffAllViewSql);
    await conn.query(built.createDiffChangesTableSql);
    await conn.query(built.createFilterViewSql);

    const positional = isPositionalKey(keyColumns);

    const summaryQuery = conn.query(`
      SELECT
        SUM(CASE WHEN "__diff_status" = 'added' THEN 1 ELSE 0 END) AS added_cnt,
        SUM(CASE WHEN "__diff_status" = 'removed' THEN 1 ELSE 0 END) AS removed_cnt,
        SUM(CASE WHEN "__diff_status" = 'modified' THEN 1 ELSE 0 END) AS modified_cnt,
        SUM(CASE WHEN "__diff_status" = 'unchanged' THEN 1 ELSE 0 END) AS unchanged_cnt
      FROM diff_all
    `);

    let duplicateKeysOld = 0;
    let duplicateKeysNew = 0;
    let summaryRes;

    if (positional) {
      summaryRes = await summaryQuery;
    } else {
      const keyGroupExpr = keyColumns.map((k) => quoteIdent(k)).join(', ');
      const [sRes, dupOldRes, dupNewRes] = await Promise.all([
        summaryQuery,
        conn.query(`
          SELECT COALESCE(SUM(cnt - 1), 0) AS dup_cnt
          FROM (SELECT COUNT(*) AS cnt FROM old_data GROUP BY ${keyGroupExpr} HAVING COUNT(*) > 1)
        `),
        conn.query(`
          SELECT COALESCE(SUM(cnt - 1), 0) AS dup_cnt
          FROM (SELECT COUNT(*) AS cnt FROM new_data GROUP BY ${keyGroupExpr} HAVING COUNT(*) > 1)
        `),
      ]);
      summaryRes = sRes;
      duplicateKeysOld = Math.round(
        parseOptionalNumber(tableToRecords(dupOldRes)[0]?.dup_cnt) ?? 0,
      );
      duplicateKeysNew = Math.round(
        parseOptionalNumber(tableToRecords(dupNewRes)[0]?.dup_cnt) ?? 0,
      );
    }

    const summaryRow = tableToRecords(summaryRes)[0] ?? {};
    const addedCount = Math.round(parseOptionalNumber(summaryRow.added_cnt) ?? 0);
    const removedCount = Math.round(parseOptionalNumber(summaryRow.removed_cnt) ?? 0);
    const modifiedCount = Math.round(parseOptionalNumber(summaryRow.modified_cnt) ?? 0);
    const unchangedCount = Math.round(parseOptionalNumber(summaryRow.unchanged_cnt) ?? 0);

    const changedCellCounts: Record<string, number> = {};
    if (this.lastSharedNonKeyColumns.length > 0 && modifiedCount > 0) {
      const colSumExprs = this.lastSharedNonKeyColumns.map((col, idx) => {
        const colLit = quoteLiteral(col);
        return `SUM(CASE WHEN list_contains(string_split("__changed_cols", chr(31)), ${colLit}) THEN 1 ELSE 0 END) AS c_${idx}`;
      });
      const cellRes = await conn.query(`
        SELECT ${colSumExprs.join(', ')}
        FROM diff_changes
        WHERE "__diff_status" = 'modified'
      `);
      const cellRow = tableToRecords(cellRes)[0] ?? {};
      this.lastSharedNonKeyColumns.forEach((col, idx) => {
        changedCellCounts[col] = Math.round(parseOptionalNumber(cellRow[`c_${idx}`]) ?? 0);
      });
    } else {
      for (const col of this.lastSharedNonKeyColumns) {
        changedCellCounts[col] = 0;
      }
    }

    const profileDiffs: ColumnProfileDiff[] = buildProfileDiffs(
      oldSchema,
      newSchema,
      this.oldStatsCache,
      this.newStatsCache,
      changedCellCounts,
    );

    const executionMs = performance.now() - t0;

    return {
      summary: {
        addedCount,
        removedCount,
        modifiedCount,
        unchangedCount,
        totalOld,
        totalNew,
        keyColumns: [...keyColumns],
        duplicateKeysOld,
        duplicateKeysNew,
        numericTolerance,
        executionMs,
        sampleMode,
      },
      changedCellCounts,
      profileDiffs,
    };
  }

  async queryDiffPage(
    options: DiffQueryOptions,
    keyColumns: string[],
  ): Promise<DiffPageResult> {
    const { conn } = await getDuckDB();
    const clauses = buildDiffWhereClauses(options);
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const sourceTable =
      options.statusFilter === 'unchanged' || options.customWhereSql.trim().length > 0
        ? 'diff_filter_view'
        : 'diff_changes';

    const selectCols = [
      '"__diff_status"',
      '"__changed_cols"',
      ...keyColumns.map((k) => quoteIdent(k)),
      ...this.lastNonKeyColumns.flatMap((col) => [
        quoteIdent(oldColAlias(col)),
        quoteIdent(newColAlias(col)),
      ]),
    ];

    const orderExpr = `CASE "__diff_status" WHEN 'modified' THEN 0 WHEN 'added' THEN 1 WHEN 'removed' THEN 2 ELSE 3 END, ${keyColumns
      .map((k) => quoteIdent(k))
      .join(', ')}`;

    try {
      const [countRes, pageRes] = await Promise.all([
        conn.query(`SELECT COUNT(*) AS cnt FROM ${sourceTable} ${whereSql}`),
        conn.query(
          `SELECT ${selectCols.join(', ')} FROM ${sourceTable} ${whereSql} ORDER BY ${orderExpr} LIMIT ${Math.max(1, Math.floor(options.limit))} OFFSET ${Math.max(0, Math.floor(options.offset))}`,
        ),
      ]);

      const totalMatching = Math.round(
        parseOptionalNumber(tableToRecords(countRes)[0]?.cnt) ?? 0,
      );
      const rawRows = tableToRecords(pageRes);

      const rows: DiffRow[] = rawRows.map((raw, i) => {
        const status = (String(raw.__diff_status ?? 'unchanged') as DiffStatus);
        const changedColsRaw = formatCellValue(raw.__changed_cols) ?? '';
        const changedCols = changedColsRaw
          .split(CHANGED_COLS_DELIM)
          .filter(Boolean);

        const keyValues: Record<string, string | null> = {};
        for (const k of keyColumns) {
          keyValues[k] = formatCellValue(raw[k]);
        }

        const oldValues: Record<string, string | null> = {};
        const newValues: Record<string, string | null> = {};
        for (const col of this.lastNonKeyColumns) {
          oldValues[col] = formatCellValue(raw[oldColAlias(col)]);
          newValues[col] = formatCellValue(raw[newColAlias(col)]);
        }

        return {
          rowIndex: options.offset + i + 1,
          status,
          changedCols,
          keyValues,
          oldValues,
          newValues,
        };
      });

      return { rows, totalMatching };
    } catch (err) {
      return {
        rows: [],
        totalMatching: 0,
        queryError: err instanceof Error ? err.message : String(err),
      };
    }
  }

  async exportDiff(
    format: 'csv' | 'parquet',
    options: Pick<DiffQueryOptions, 'statusFilter' | 'changedColumnFilter' | 'customWhereSql'>,
    keyColumns: string[],
  ): Promise<Blob> {
    const { db, conn } = await getDuckDB();
    const ext = format === 'parquet' ? 'parquet' : 'csv';
    const exportPath = `duckdiff_export_${Date.now()}.${ext}`;

    try {
      const sql = buildExportSql(
        exportPath,
        format,
        options,
        keyColumns,
        this.lastNonKeyColumns,
      );
      await conn.query(sql);
      const buffer = await db.copyFileToBuffer(exportPath);
      const safeBytes = new Uint8Array(buffer.byteLength);
      safeBytes.set(buffer);
      return new Blob([safeBytes], {
        type:
          format === 'parquet'
            ? 'application/vnd.apache.parquet'
            : 'text/csv;charset=utf-8',
      });
    } finally {
      try {
        await db.dropFile(exportPath);
      } catch {
        // Ignore cleanup failure.
      }
    }
  }
}

export const diffRunner = new DiffRunner();
