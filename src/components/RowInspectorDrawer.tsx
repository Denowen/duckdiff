import { useState, useEffect } from 'react';
import { X, KeyRound } from 'lucide-react';
import type { ColumnProfileDiff, DiffRow } from '../engine/types.ts';
import { ROW_INDEX_KEY } from '../engine/sqlBuilder.ts';

interface RowInspectorDrawerProps {
  row: DiffRow | null;
  keyColumns: string[];
  profileDiffs: ColumnProfileDiff[];
  onClose: () => void;
}

function ValueDisplay({ value }: { value: string | null | undefined }) {
  if (value === null || value === undefined) {
    return (
      <span className="rounded bg-slate-500/15 px-1.5 py-0.5 font-data text-[11px] italic text-ink-subtle">
        NULL
      </span>
    );
  }
  if (value === '') {
    return <span className="font-data text-[11px] italic text-ink-subtle">&quot;&quot;</span>;
  }
  return <span className="font-data text-xs break-all">{value}</span>;
}

export function RowInspectorDrawer({
  row,
  keyColumns,
  profileDiffs,
  onClose,
}: RowInspectorDrawerProps) {
  const [onlyChanged, setOnlyChanged] = useState(false);

  useEffect(() => {
    if (!row) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEsc);
    return () => document.removeEventListener('keydown', onEsc);
  }, [row, onClose]);

  if (!row) return null;

  const keySet = new Set(keyColumns);
  const changedSet = new Set(row.changedCols);

  const visibleCols = profileDiffs.filter((p) => {
    if (!onlyChanged) return true;
    if (keySet.has(p.name)) return true;
    return changedSet.has(p.name) || p.status === 'added' || p.status === 'removed';
  });

  const badgeStyles: Record<DiffRow['status'], string> = {
    added: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    removed: 'border-rose-500/40 bg-rose-500/15 text-rose-600 dark:text-rose-400',
    modified: 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400',
    unchanged: 'border-line bg-panel-alt text-ink-subtle',
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]">
      <div className="flex-1" onClick={onClose} aria-hidden />
      <aside
        className="flex h-full w-full max-w-xl flex-col border-l border-line bg-panel shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-label="Row inspector"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`rounded border px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase ${badgeStyles[row.status]}`}
              >
                {row.status}
              </span>
              {row.status === 'modified' && (
                <span className="text-xs text-ink-subtle">
                  {row.changedCols.length} changed{' '}
                  {row.changedCols.length === 1 ? 'field' : 'fields'}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {keyColumns.map((k) => (
                <span
                  key={k}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-data text-xs font-semibold text-ink"
                >
                  <KeyRound className="h-3 w-3 text-amber-500" />
                  <span className="text-ink-subtle">{k === ROW_INDEX_KEY ? 'Row #' : `${k}:`}</span>
                  <span>{row.keyValues[k] ?? 'NULL'}</span>
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-line bg-panel-alt text-ink-muted hover:text-ink"
            aria-label="Close inspector"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-between border-b border-line bg-panel-alt/50 px-5 py-2.5 text-xs">
          <span className="text-ink-subtle">Side-by-side column comparison</span>
          <label className="flex cursor-pointer items-center gap-2 font-medium text-ink">
            <input
              type="checkbox"
              checked={onlyChanged}
              onChange={(e) => setOnlyChanged(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-500"
            />
            <span>Changed fields only</span>
          </label>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line text-[11px] font-semibold text-ink-subtle uppercase">
                <th className="pb-2 pr-3">Column</th>
                <th className="pb-2 pr-3">Baseline (Old)</th>
                <th className="pb-2">Target (New)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {visibleCols.map((col) => {
                const isKey = keySet.has(col.name);
                const isChanged = row.status === 'modified' && changedSet.has(col.name);
                const oldVal = isKey ? row.keyValues[col.name] : row.oldValues[col.name];
                const newVal = isKey ? row.keyValues[col.name] : row.newValues[col.name];

                return (
                  <tr key={col.name} className={isChanged ? 'bg-amber-500/10' : ''}>
                    <td className="py-2.5 pr-3 align-top">
                      <div className="flex items-center gap-1 font-data font-semibold text-ink">
                        {isKey && <KeyRound className="h-3 w-3 text-amber-500" />}
                        <span>{col.name}</span>
                      </div>
                      <div className="mt-0.5 font-data text-[10px] text-ink-subtle">
                        {col.status === 'type_changed'
                          ? `${col.oldType} → ${col.newType}`
                          : (col.newType ?? col.oldType)}
                      </div>
                    </td>
                    <td
                      className={`py-2.5 pr-3 align-top ${
                        isChanged ? 'text-rose-600 line-through dark:text-rose-400' : 'text-ink-muted'
                      }`}
                    >
                      {col.status === 'added' || row.status === 'added' ? (
                        <span className="text-[11px] text-ink-subtle">—</span>
                      ) : (
                        <ValueDisplay value={oldVal} />
                      )}
                    </td>
                    <td
                      className={`py-2.5 align-top ${
                        isChanged
                          ? 'font-medium text-emerald-700 dark:text-emerald-400'
                          : 'text-ink'
                      }`}
                    >
                      {col.status === 'removed' || row.status === 'removed' ? (
                        <span className="text-[11px] text-ink-subtle">—</span>
                      ) : (
                        <ValueDisplay value={newVal} />
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </aside>
    </div>
  );
}
