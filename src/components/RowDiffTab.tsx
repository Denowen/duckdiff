import { useEffect, useMemo, useRef, useState } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Loader2,
  X,
  ArrowRight,
  Columns3,
  AlertCircle,
} from 'lucide-react';
import type {
  ColumnProfileDiff,
  DiffRow,
  DiffSummary,
  StatusFilter,
} from '../engine/types.ts';
import { ROW_INDEX_KEY } from '../engine/sqlBuilder.ts';
import { formatNumber } from '../utils/fileFormat.ts';

interface RowDiffTabProps {
  summary: DiffSummary;
  profileDiffs: ColumnProfileDiff[];
  keyColumns: string[];
  statusFilter: StatusFilter;
  onChangeStatusFilter: (status: StatusFilter) => void;
  changedColumnFilter: string | null;
  onChangeColumnFilter: (col: string | null) => void;
  customWhereSql: string;
  onApplyCustomWhere: (sql: string) => void;
  rows: DiffRow[];
  totalMatching: number;
  page: number;
  pageSize: number;
  onChangePage: (page: number) => void;
  isLoadingRows: boolean;
  queryError?: string;
  onSelectRow: (row: DiffRow) => void;
}

const STATUS_STYLE: Record<DiffRow['status'], { symbol: string; gutter: string; rowBg: string }> = {
  added: {
    symbol: '+',
    gutter: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-400',
    rowBg: 'bg-emerald-500/[0.06] hover:bg-emerald-500/[0.11]',
  },
  removed: {
    symbol: '−',
    gutter: 'bg-rose-500/20 text-rose-600 dark:text-rose-400',
    rowBg: 'bg-rose-500/[0.06] hover:bg-rose-500/[0.11]',
  },
  modified: {
    symbol: '~',
    gutter: 'bg-amber-500/20 text-amber-600 dark:text-amber-400',
    rowBg: 'hover:bg-panel-alt/70',
  },
  unchanged: {
    symbol: '=',
    gutter: 'bg-panel-alt text-ink-subtle',
    rowBg: 'opacity-80 hover:bg-panel-alt/60',
  },
};

function NullBadge() {
  return (
    <span className="rounded bg-slate-500/15 px-1 py-0.5 font-data text-[10px] italic text-ink-subtle">
      NULL
    </span>
  );
}

function renderValue(val: string | null | undefined) {
  if (val === null || val === undefined) return <NullBadge />;
  if (val === '') {
    return (
      <span className="font-data text-[10px] italic text-ink-subtle">&quot;&quot;</span>
    );
  }
  return <span className="truncate font-data">{val}</span>;
}

export function RowDiffTab({
  summary,
  profileDiffs,
  keyColumns,
  statusFilter,
  onChangeStatusFilter,
  changedColumnFilter,
  onChangeColumnFilter,
  customWhereSql,
  onApplyCustomWhere,
  rows,
  totalMatching,
  page,
  pageSize,
  onChangePage,
  isLoadingRows,
  queryError,
  onSelectRow,
}: RowDiffTabProps) {
  const [whereDraft, setWhereDraft] = useState(customWhereSql);
  const [changedColsOnly, setChangedColsOnly] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setWhereDraft(customWhereSql);
  }, [customWhereSql]);

  const keySet = useMemo(() => new Set(keyColumns), [keyColumns]);
  const nonKeyProfiles = useMemo(
    () => profileDiffs.filter((p) => !keySet.has(p.name)),
    [profileDiffs, keySet],
  );
  const sharedNonKeyCols = useMemo(
    () => nonKeyProfiles.filter((p) => p.oldType !== null && p.newType !== null),
    [nonKeyProfiles],
  );

  const visibleDataCols = useMemo(() => {
    if (!changedColsOnly) return nonKeyProfiles.map((p) => p.name);
    const activeSet = new Set<string>();
    for (const r of rows) {
      for (const c of r.changedCols) activeSet.add(c);
    }
    for (const p of nonKeyProfiles) {
      if (p.status === 'added' || p.status === 'removed') activeSet.add(p.name);
    }
    if (changedColumnFilter) activeSet.add(changedColumnFilter);
    const list = nonKeyProfiles.map((p) => p.name).filter((name) => activeSet.has(name));
    return list.length > 0 ? list : nonKeyProfiles.map((p) => p.name);
  }, [changedColsOnly, nonKeyProfiles, rows, changedColumnFilter]);

  const colWidth = (name: string) => (changedColumnFilter === name ? 230 : 185);
  const statusColWidth = 52;
  const keyColWidth = 140;
  const keyTotalWidth = keyColumns.reduce(
    (sum, k) => sum + (k === ROW_INDEX_KEY ? 84 : keyColWidth),
    0,
  );
  const totalGridWidth =
    statusColWidth +
    keyTotalWidth +
    visibleDataCols.reduce((sum, col) => sum + colWidth(col), 0);

  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 40,
    overscan: 12,
  });

  const totalPages = Math.max(1, Math.ceil(totalMatching / pageSize));
  const totalChanges = summary.addedCount + summary.removedCount + summary.modifiedCount;

  const statusTabs: Array<{ id: StatusFilter; label: string; count: number; color: string }> = [
    { id: 'all_changes', label: 'All Changes', count: totalChanges, color: 'text-ink' },
    { id: 'modified', label: 'Modified', count: summary.modifiedCount, color: 'text-amber-500' },
    { id: 'added', label: 'Added', count: summary.addedCount, color: 'text-emerald-500' },
    { id: 'removed', label: 'Removed', count: summary.removedCount, color: 'text-rose-500' },
    { id: 'unchanged', label: 'Unchanged', count: summary.unchangedCount, color: 'text-ink-subtle' },
  ];

  const handleWhereSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onApplyCustomWhere(whereDraft.trim());
  };

  const clearWhere = () => {
    setWhereDraft('');
    onApplyCustomWhere('');
  };

  const colTypeMap = useMemo(
    () => new Map(profileDiffs.map((p) => [p.name, p])),
    [profileDiffs],
  );

  return (
    <div className="space-y-3">
      {/* Status pills + column filter + toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {statusTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeStatusFilter(tab.id)}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                statusFilter === tab.id
                  ? 'border-amber-500/50 bg-amber-500/15 text-ink'
                  : 'border-line bg-panel text-ink-subtle hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`font-data text-[11px] font-semibold tabular-nums ${tab.color}`}>
                {formatNumber(tab.count)}
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={changedColumnFilter ?? ''}
            onChange={(e) => onChangeColumnFilter(e.target.value || null)}
            aria-label="Filter by changed column"
            className="rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs text-ink focus:border-amber-500 focus:outline-none"
          >
            <option value="">All changed columns</option>
            {sharedNonKeyCols.map((col) => (
              <option key={col.name} value={col.name}>
                Changed: {col.name}
                {col.changedCellCount !== null ? ` (${formatNumber(col.changedCellCount)})` : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setChangedColsOnly((prev) => !prev)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              changedColsOnly
                ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                : 'border-line bg-panel text-ink-subtle hover:text-ink'
            }`}
          >
            <Columns3 className="h-3.5 w-3.5" />
            <span>Changed cols only</span>
          </button>
        </div>
      </div>

      {/* Custom SQL WHERE filter bar */}
      <form onSubmit={handleWhereSubmit} className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[260px] flex-1">
          <Filter className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
          <input
            type="text"
            value={whereDraft}
            onChange={(e) => setWhereDraft(e.target.value)}
            placeholder="Optional SQL WHERE filter, e.g. order_total > 250 AND region = 'EU'"
            className="w-full rounded-lg border border-line bg-panel py-1.5 pr-8 pl-8 font-data text-xs text-ink placeholder:text-ink-subtle focus:border-amber-500 focus:outline-none"
          />
          {whereDraft && (
            <button
              type="button"
              onClick={clearWhere}
              className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-ink-subtle hover:text-ink"
              aria-label="Clear SQL filter"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="cursor-pointer rounded-lg border border-line bg-panel-alt px-3 py-1.5 text-xs font-medium text-ink transition hover:border-amber-500/50 hover:text-amber-500"
        >
          Apply SQL
        </button>
      </form>

      {queryError && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="font-data break-all">{queryError}</span>
        </div>
      )}

      {/* Virtualized Diff Grid */}
      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        <div
          ref={scrollRef}
          className="relative h-[520px] overflow-auto"
          aria-busy={isLoadingRows}
        >
          <div style={{ minWidth: `${totalGridWidth}px` }}>
            {/* Sticky Header */}
            <div className="sticky top-0 z-10 flex border-b border-line bg-panel-alt text-[11px] font-semibold text-ink-subtle">
              <div
                style={{ width: statusColWidth }}
                className="flex shrink-0 items-center justify-center border-r border-line px-2 py-2.5"
              >
                Diff
              </div>
              {keyColumns.map((k) => {
                const isRowIdx = k === ROW_INDEX_KEY;
                return (
                  <div
                    key={k}
                    style={{ width: isRowIdx ? 84 : keyColWidth }}
                    className="flex shrink-0 items-center gap-1 truncate border-r border-line bg-amber-500/[0.06] px-3 py-2.5 font-data text-ink"
                    title={isRowIdx ? 'Row Index (positional)' : k}
                  >
                    {isRowIdx ? (
                      <span className="text-amber-500">#</span>
                    ) : (
                      <>
                        <span className="text-[10px] text-amber-500">PK</span>
                        <span className="truncate">{k}</span>
                      </>
                    )}
                  </div>
                );
              })}
              {visibleDataCols.map((col) => {
                const prof = colTypeMap.get(col);
                return (
                  <div
                    key={col}
                    style={{ width: colWidth(col) }}
                    className={`flex shrink-0 items-center justify-between gap-1 truncate border-r border-line px-3 py-2.5 font-data ${
                      changedColumnFilter === col ? 'bg-amber-500/10 text-amber-500' : ''
                    }`}
                    title={col}
                  >
                    <span className="truncate">{col}</span>
                    {prof?.status === 'added' && (
                      <span className="shrink-0 rounded bg-emerald-500/20 px-1 text-[9px] text-emerald-500">
                        NEW
                      </span>
                    )}
                    {prof?.status === 'removed' && (
                      <span className="shrink-0 rounded bg-rose-500/20 px-1 text-[9px] text-rose-500">
                        DEL
                      </span>
                    )}
                    {prof?.status === 'type_changed' && (
                      <span className="shrink-0 rounded bg-violet-500/20 px-1 text-[9px] text-violet-500">
                        TYPE
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Virtualized Rows */}
            {isLoadingRows ? (
              <div className="flex h-64 items-center justify-center gap-2 text-xs text-ink-subtle">
                <Loader2 className="h-4 w-4 animate-spin text-amber-500" />
                Querying DuckDB-Wasm…
              </div>
            ) : rows.length === 0 ? (
              <div className="flex h-64 items-center justify-center text-xs text-ink-subtle">
                No rows match the current filter.
              </div>
            ) : (
              <div
                style={{
                  height: `${rowVirtualizer.getTotalSize()}px`,
                  position: 'relative',
                }}
              >
                {rowVirtualizer.getVirtualItems().map((vItem) => {
                  const row = rows[vItem.index]!;
                  const style = STATUS_STYLE[row.status];
                  const changedSet = new Set(row.changedCols);

                  return (
                    <div
                      key={`${row.rowIndex}-${vItem.index}`}
                      role="button"
                      tabIndex={0}
                      onClick={() => onSelectRow(row)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectRow(row);
                        }
                      }}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        width: '100%',
                        height: `${vItem.size}px`,
                        transform: `translateY(${vItem.start}px)`,
                      }}
                      className={`flex cursor-pointer border-b border-line/70 text-xs transition ${style.rowBg}`}
                    >
                      <div
                        style={{ width: statusColWidth }}
                        className={`flex shrink-0 items-center justify-center border-r border-line font-data text-sm font-bold ${style.gutter}`}
                      >
                        {style.symbol}
                      </div>

                      {keyColumns.map((k) => {
                        const isRowIdx = k === ROW_INDEX_KEY;
                        return (
                          <div
                            key={k}
                            style={{ width: isRowIdx ? 84 : keyColWidth }}
                            className="flex shrink-0 items-center truncate border-r border-line bg-panel-alt/25 px-3 font-data font-medium text-ink"
                          >
                            {renderValue(row.keyValues[k])}
                          </div>
                        );
                      })}

                      {visibleDataCols.map((col) => {
                        const isChanged = row.status === 'modified' && changedSet.has(col);
                        const prof = colTypeMap.get(col);

                        if (isChanged) {
                          return (
                            <div
                              key={col}
                              style={{ width: colWidth(col) }}
                              className="flex shrink-0 items-center gap-1 overflow-hidden border-r border-line bg-amber-500/10 px-2.5"
                              title={`${row.oldValues[col] ?? 'NULL'} → ${row.newValues[col] ?? 'NULL'}`}
                            >
                              <span className="max-w-[44%] truncate rounded bg-rose-500/15 px-1 py-0.5 font-data text-[11px] text-rose-600 line-through dark:text-rose-400">
                                {row.oldValues[col] === null ? 'NULL' : row.oldValues[col]}
                              </span>
                              <ArrowRight className="h-3 w-3 shrink-0 text-amber-500" />
                              <span className="max-w-[44%] truncate rounded bg-emerald-500/15 px-1 py-0.5 font-data text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                                {row.newValues[col] === null ? 'NULL' : row.newValues[col]}
                              </span>
                            </div>
                          );
                        }

                        const cellVal =
                          row.status === 'removed' || prof?.status === 'removed'
                            ? row.oldValues[col]
                            : row.newValues[col];

                        return (
                          <div
                            key={col}
                            style={{ width: colWidth(col) }}
                            className="flex shrink-0 items-center truncate border-r border-line px-3 text-ink-muted"
                          >
                            {renderValue(cellVal)}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer / Pagination */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-panel-alt/60 px-4 py-2 text-xs text-ink-subtle">
          <div className="tabular-nums">
            Showing{' '}
            <span className="font-data font-medium text-ink">
              {totalMatching === 0 ? 0 : formatNumber((page - 1) * pageSize + 1)}–
              {formatNumber(Math.min(page * pageSize, totalMatching))}
            </span>{' '}
            of <span className="font-data font-medium text-ink">{formatNumber(totalMatching)}</span>{' '}
            matching rows · Click any row to inspect all fields
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangePage(Math.max(1, page - 1))}
              disabled={page <= 1 || isLoadingRows}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-xs font-medium text-ink transition hover:border-amber-500/50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="px-2 font-data text-[11px] tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => onChangePage(Math.min(totalPages, page + 1))}
              disabled={page >= totalPages || isLoadingRows}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-line bg-panel px-2 py-1 text-xs font-medium text-ink transition hover:border-amber-500/50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
