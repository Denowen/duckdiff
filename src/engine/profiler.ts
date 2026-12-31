import type * as duckdb from '@duckdb/duckdb-wasm';
import {
  formatCellValue,
  isNumericDuckDBType,
  parseNullPercentage,
  parseOptionalNumber,
} from './arrowUtils.ts';
import { quoteIdent } from './sqlBuilder.ts';
import type {
  ColumnProfileDiff,
  ColumnSchema,
  ColumnStats,
  KeyCandidate,
  SchemaAlert,
} from './types.ts';

function getRowField(row: Record<string, unknown>, key: string): unknown {
  return row[key];
}

function tableToRecords(table: { toArray: () => Array<{ toJSON: () => Record<string, unknown> }> }): Record<string, unknown>[] {
  return table.toArray().map((row) => row.toJSON());
}

export async function describeRelation(
  conn: duckdb.AsyncDuckDBConnection,
  relationName: string,
): Promise<ColumnSchema[]> {
  const result = await conn.query(`DESCRIBE ${quoteIdent(relationName)}`);
  const rows = tableToRecords(result);
  return rows.map((r) => ({
    name: String(getRowField(r, 'column_name') ?? ''),
    type: String(getRowField(r, 'column_type') ?? 'VARCHAR'),
    nullable: String(getRowField(r, 'null') ?? 'YES').toUpperCase() !== 'NO',
  }));
}

export async function summarizeRelation(
  conn: duckdb.AsyncDuckDBConnection,
  relationName: string,
): Promise<ColumnStats[]> {
  const result = await conn.query(`
    SELECT
      column_name,
      column_type,
      min,
      max,
      TRY_CAST(approx_unique AS DOUBLE) AS approx_unique,
      TRY_CAST(avg AS DOUBLE) AS avg,
      TRY_CAST(std AS DOUBLE) AS std,
      q25,
      TRY_CAST(q50 AS DOUBLE) AS q50,
      q75,
      TRY_CAST(count AS DOUBLE) AS count,
      TRY_CAST(null_percentage AS DOUBLE) AS null_percentage
    FROM (SUMMARIZE SELECT * FROM ${quoteIdent(relationName)})
  `);
  const rows = tableToRecords(result);

  return rows.map((r) => {
    const name = String(getRowField(r, 'column_name') ?? '');
    const type = String(getRowField(r, 'column_type') ?? 'VARCHAR');
    const countVal = parseOptionalNumber(getRowField(r, 'count')) ?? 0;

    return {
      name,
      type,
      min: formatCellValue(getRowField(r, 'min')),
      max: formatCellValue(getRowField(r, 'max')),
      approxUnique: parseOptionalNumber(getRowField(r, 'approx_unique')),
      avg: parseOptionalNumber(getRowField(r, 'avg')),
      std: parseOptionalNumber(getRowField(r, 'std')),
      q25: formatCellValue(getRowField(r, 'q25')),
      q50: parseOptionalNumber(getRowField(r, 'q50')),
      q75: formatCellValue(getRowField(r, 'q75')),
      count: Math.round(countVal),
      nullPercentage: parseNullPercentage(getRowField(r, 'null_percentage')),
    };
  });
}

export function buildProfileDiffs(
  oldSchema: ColumnSchema[],
  newSchema: ColumnSchema[],
  oldStatsList: ColumnStats[],
  newStatsList: ColumnStats[],
  changedCellCounts: Record<string, number> = {},
): ColumnProfileDiff[] {
  const oldSchemaMap = new Map(oldSchema.map((c) => [c.name, c]));
  const newSchemaMap = new Map(newSchema.map((c) => [c.name, c]));
  const oldStatsMap = new Map(oldStatsList.map((s) => [s.name, s]));
  const newStatsMap = new Map(newStatsList.map((s) => [s.name, s]));

  const orderedNames: string[] = [];
  for (const col of oldSchema) orderedNames.push(col.name);
  for (const col of newSchema) {
    if (!oldSchemaMap.has(col.name)) orderedNames.push(col.name);
  }

  return orderedNames.map((name) => {
    const oldCol = oldSchemaMap.get(name) ?? null;
    const newCol = newSchemaMap.get(name) ?? null;
    const oldStats = oldStatsMap.get(name) ?? null;
    const newStats = newStatsMap.get(name) ?? null;

    let status: ColumnProfileDiff['status'];
    if (oldCol && !newCol) {
      status = 'removed';
    } else if (!oldCol && newCol) {
      status = 'added';
    } else if (oldCol && newCol && oldCol.type.trim().toUpperCase() !== newCol.type.trim().toUpperCase()) {
      status = 'type_changed';
    } else {
      status = 'matched';
    }

    const nullDeltaPp =
      oldStats && newStats
        ? Number((newStats.nullPercentage - oldStats.nullPercentage).toFixed(2))
        : null;

    const uniqueDelta =
      oldStats?.approxUnique !== null &&
      oldStats?.approxUnique !== undefined &&
      newStats?.approxUnique !== null &&
      newStats?.approxUnique !== undefined
        ? Math.round(newStats.approxUnique - oldStats.approxUnique)
        : null;

    const avgDeltaPct =
      oldStats?.avg !== null &&
      oldStats?.avg !== undefined &&
      newStats?.avg !== null &&
      newStats?.avg !== undefined &&
      Math.abs(oldStats.avg) > 1e-12
        ? Number((((newStats.avg - oldStats.avg) / Math.abs(oldStats.avg)) * 100).toFixed(2))
        : null;

    const isNullSpike = nullDeltaPp !== null && Math.abs(nullDeltaPp) >= 5;
    const isNumeric = isNumericDuckDBType(newCol?.type ?? oldCol?.type);

    return {
      name,
      status,
      oldType: oldCol?.type ?? null,
      newType: newCol?.type ?? null,
      oldStats,
      newStats,
      nullDeltaPp,
      uniqueDelta,
      avgDeltaPct,
      changedCellCount: name in changedCellCounts ? (changedCellCounts[name] ?? 0) : null,
      isNullSpike,
      isNumeric,
    };
  });
}

export function generateSchemaAlerts(profileDiffs: ColumnProfileDiff[]): SchemaAlert[] {
  const alerts: SchemaAlert[] = [];

  for (const p of profileDiffs) {
    if (p.status === 'removed') {
      alerts.push({
        severity: 'critical',
        column: p.name,
        title: 'Column removed',
        detail: `Present in baseline as ${p.oldType ?? 'UNKNOWN'}, missing in target dataset.`,
      });
    } else if (p.status === 'type_changed') {
      alerts.push({
        severity: 'critical',
        column: p.name,
        title: 'Data type shift',
        detail: `Changed from ${p.oldType} to ${p.newType}.`,
      });
    }

    if (p.isNullSpike && p.oldStats && p.newStats && p.nullDeltaPp !== null) {
      const sign = p.nullDeltaPp > 0 ? '+' : '';
      alerts.push({
        severity: 'warning',
        column: p.name,
        title: p.nullDeltaPp > 0 ? 'NULL rate spike' : 'NULL rate drop',
        detail: `${p.oldStats.nullPercentage.toFixed(1)}% → ${p.newStats.nullPercentage.toFixed(1)}% (${sign}${p.nullDeltaPp.toFixed(1)}pp).`,
      });
    }

    if (p.status === 'added') {
      alerts.push({
        severity: 'info',
        column: p.name,
        title: 'Column added',
        detail: `New ${p.newType ?? 'UNKNOWN'} column introduced in target dataset.`,
      });
    } else if (
      p.isNumeric &&
      p.avgDeltaPct !== null &&
      Math.abs(p.avgDeltaPct) >= 25 &&
      p.oldStats?.avg !== null &&
      p.newStats?.avg !== null
    ) {
      const sign = p.avgDeltaPct > 0 ? '+' : '';
      alerts.push({
        severity: 'info',
        column: p.name,
        title: 'Large mean shift',
        detail: `Average moved ${sign}${p.avgDeltaPct.toFixed(1)}% (${p.oldStats?.avg.toFixed(2)} → ${p.newStats?.avg.toFixed(2)}).`,
      });
    }
  }

  const order = { critical: 0, warning: 1, info: 2 };
  return alerts.sort((a, b) => order[a.severity] - order[b.severity]);
}

function keyNameBonus(name: string): number {
  const lower = name.toLowerCase();
  if (lower === 'id') return 0.25;
  if (lower.endsWith('_id') || lower.endsWith('id')) return 0.2;
  if (lower.includes('uuid') || lower.includes('guid')) return 0.18;
  if (lower.includes('key') || lower.includes('code') || lower.includes('sku')) return 0.1;
  return 0;
}

export async function detectKeyCandidates(
  conn: duckdb.AsyncDuckDBConnection,
  oldSchema: ColumnSchema[],
  newSchema: ColumnSchema[],
  oldRowCount: number,
  newRowCount: number,
): Promise<KeyCandidate[]> {
  const newNames = new Set(newSchema.map((c) => c.name));
  const sharedCols = oldSchema.map((c) => c.name).filter((name) => newNames.has(name));
  if (sharedCols.length === 0) return [];

  const selectOld = sharedCols.flatMap((col, i) => {
    const q = quoteIdent(col);
    return [
      `COUNT(DISTINCT ${q}) AS d_${i}`,
      `COUNT(*) - COUNT(${q}) AS n_${i}`,
    ];
  });

  const [oldRes, newRes] = await Promise.all([
    conn.query(`SELECT ${selectOld.join(', ')} FROM old_data`),
    conn.query(`SELECT ${selectOld.join(', ')} FROM new_data`),
  ]);

  const oldRow = tableToRecords(oldRes)[0] ?? {};
  const newRow = tableToRecords(newRes)[0] ?? {};

  const candidates: KeyCandidate[] = sharedCols.map((col, i) => {
    const distinctOld = parseOptionalNumber(getRowField(oldRow, `d_${i}`)) ?? 0;
    const distinctNew = parseOptionalNumber(getRowField(newRow, `d_${i}`)) ?? 0;
    const nullOld = Math.round(parseOptionalNumber(getRowField(oldRow, `n_${i}`)) ?? 0);
    const nullNew = Math.round(parseOptionalNumber(getRowField(newRow, `n_${i}`)) ?? 0);

    const uniqueRatioOld = oldRowCount > 0 ? distinctOld / oldRowCount : 0;
    const uniqueRatioNew = newRowCount > 0 ? distinctNew / newRowCount : 0;
    const isPerfectKey =
      uniqueRatioOld === 1 && uniqueRatioNew === 1 && nullOld === 0 && nullNew === 0;
    const nullPenalty =
      (oldRowCount > 0 ? nullOld / oldRowCount : 0) +
      (newRowCount > 0 ? nullNew / newRowCount : 0);

    const score =
      (isPerfectKey ? 10 : 0) +
      (uniqueRatioOld + uniqueRatioNew) * 2 -
      nullPenalty * 3 +
      keyNameBonus(col);

    return {
      column: col,
      uniqueRatioOld,
      uniqueRatioNew,
      nullCountOld: nullOld,
      nullCountNew: nullNew,
      score,
    };
  });

  return candidates.sort((a, b) => b.score - a.score);
}
