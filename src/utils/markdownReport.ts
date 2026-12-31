import type {
  ColumnProfileDiff,
  DatasetMeta,
  DiffRow,
  DiffSummary,
  SchemaAlert,
} from '../engine/types.ts';
import { formatCompactNumber } from '../engine/arrowUtils.ts';
import { ROW_INDEX_KEY } from '../engine/sqlBuilder.ts';
import { formatNumber } from './fileFormat.ts';

export interface MarkdownReportInput {
  oldMeta: DatasetMeta;
  newMeta: DatasetMeta;
  summary: DiffSummary;
  profileDiffs: ColumnProfileDiff[];
  alerts: SchemaAlert[];
  sampleRows: DiffRow[];
  maxSampleRows?: number;
}

function escapeMd(val: string | null | undefined): string {
  if (val === null || val === undefined) return '`NULL`';
  if (val === '') return '`""`';
  return val.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function formatMdPct(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return `${value.toFixed(1)}%`;
}

export function generateMarkdownReport(input: MarkdownReportInput): string {
  const {
    oldMeta,
    newMeta,
    summary,
    profileDiffs,
    alerts,
    sampleRows,
    maxSampleRows = 15,
  } = input;

  const lines: string[] = [];

  lines.push(`## duckdiff Report: \`${oldMeta.name}\` vs \`${newMeta.name}\``);
  lines.push('');
  lines.push(
    `**+${formatNumber(summary.addedCount)} added** · **-${formatNumber(summary.removedCount)} removed** · **~${formatNumber(summary.modifiedCount)} modified** · ${formatNumber(summary.unchangedCount)} unchanged`,
  );
  lines.push('');

  lines.push('| Property | Value |');
  lines.push('| :--- | :--- |');
  lines.push(
    `| Baseline (Old) | \`${oldMeta.name}\` (${oldMeta.format.toUpperCase()}, ${formatNumber(summary.totalOld)} rows, ${oldMeta.columnCount} cols) |`,
  );
  lines.push(
    `| Target (New) | \`${newMeta.name}\` (${newMeta.format.toUpperCase()}, ${formatNumber(summary.totalNew)} rows, ${newMeta.columnCount} cols) |`,
  );
  const formatKeyName = (k: string) => (k === ROW_INDEX_KEY ? 'Row Index (#)' : `\`${k}\``);
  lines.push(`| Key Column(s) | ${summary.keyColumns.map(formatKeyName).join(', ')} |`);
  lines.push(`| Numeric Tolerance | \`${summary.numericTolerance}\` |`);
  if (summary.sampleMode) {
    lines.push('| Mode | Sampled (first 100,000 rows per file) |');
  }
  lines.push(`| Engine Runtime | ${Math.round(summary.executionMs)} ms (in-browser DuckDB-Wasm) |`);
  lines.push('');

  if (alerts.length > 0) {
    lines.push('### Schema & Quality Alerts');
    lines.push('');
    for (const alert of alerts) {
      const icon =
        alert.severity === 'critical' ? '🔴' : alert.severity === 'warning' ? '🟡' : '🔵';
      lines.push(`- ${icon} **${alert.title}** (\`${alert.column}\`): ${alert.detail}`);
    }
    lines.push('');
  }

  const interestingProfiles = profileDiffs.filter(
    (p) =>
      p.status !== 'matched' ||
      p.isNullSpike ||
      (p.changedCellCount !== null && p.changedCellCount > 0) ||
      (p.avgDeltaPct !== null && Math.abs(p.avgDeltaPct) >= 1),
  );

  lines.push('### Schema & Profile Drift');
  lines.push('');
  if (interestingProfiles.length === 0) {
    lines.push('_No schema drift or column distribution changes detected._');
  } else {
    lines.push('| Column | Status | Type | NULL % (Old → New) | Mean (Old → New) | Changed Cells |');
    lines.push('| :--- | :--- | :--- | :--- | :--- | ---: |');
    for (const p of interestingProfiles) {
      const typeCell =
        p.status === 'type_changed'
          ? `\`${p.oldType}\` → \`${p.newType}\``
          : `\`${p.newType ?? p.oldType ?? '?'}\``;
      const nullDelta =
        p.nullDeltaPp !== null && Math.abs(p.nullDeltaPp) >= 0.05
          ? ` (${p.nullDeltaPp > 0 ? '+' : ''}${p.nullDeltaPp.toFixed(1)}pp)`
          : '';
      const nullCell = `${formatMdPct(p.oldStats?.nullPercentage)} → ${formatMdPct(p.newStats?.nullPercentage)}${nullDelta}`;
      const meanCell = p.isNumeric
        ? `${formatCompactNumber(p.oldStats?.avg ?? null)} → ${formatCompactNumber(p.newStats?.avg ?? null)}`
        : '—';
      const changedCell =
        p.changedCellCount !== null ? formatNumber(p.changedCellCount) : '—';
      const statusLabel = p.status.replace('_', ' ').toUpperCase();
      lines.push(`| \`${p.name}\` | ${statusLabel} | ${typeCell} | ${nullCell} | ${meanCell} | ${changedCell} |`);
    }
  }
  lines.push('');

  const preview = sampleRows.filter((r) => r.status !== 'unchanged').slice(0, maxSampleRows);
  if (preview.length > 0) {
    lines.push(`### Sample Changed Rows (first ${preview.length})`);
    lines.push('');
    const keyHeader = summary.keyColumns
      .map((k) => (k === ROW_INDEX_KEY ? '#' : k))
      .join(' / ');
    lines.push(`| Status | ${keyHeader} | Changes |`);
    lines.push('| :--- | :--- | :--- |');
    for (const row of preview) {
      const statusBadge =
        row.status === 'added'
          ? '`+added`'
          : row.status === 'removed'
            ? '`-removed`'
            : '`~modified`';
      const keyStr = summary.keyColumns
        .map((k) => escapeMd(row.keyValues[k]))
        .join(' / ');
      let changeSummary: string;
      if (row.status === 'added') {
        changeSummary = 'New row inserted';
      } else if (row.status === 'removed') {
        changeSummary = 'Row removed';
      } else {
        const shown = row.changedCols.slice(0, 4).map((col) => {
          return `\`${col}\`: ${escapeMd(row.oldValues[col])} → ${escapeMd(row.newValues[col])}`;
        });
        if (row.changedCols.length > 4) {
          shown.push(`+${row.changedCols.length - 4} more`);
        }
        changeSummary = shown.join(', ');
      }
      lines.push(`| ${statusBadge} | ${keyStr} | ${changeSummary} |`);
    }
    lines.push('');
  }

  lines.push(
    '_Generated locally with [duckdiff](https://github.com/Denowen/duckdiff) (DuckDB-Wasm · 0 bytes uploaded)_',
  );

  return lines.join('\n');
}
