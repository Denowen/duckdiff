import { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Info,
  KeyRound,
  Search,
  ArrowRight,
} from 'lucide-react';
import { formatCompactNumber } from '../engine/arrowUtils.ts';
import type { ColumnProfileDiff, SchemaAlert } from '../engine/types.ts';
import { formatNumber } from '../utils/fileFormat.ts';

interface SchemaProfileTabProps {
  profileDiffs: ColumnProfileDiff[];
  alerts: SchemaAlert[];
  keyColumns: string[];
  onFilterColumnInDiff: (column: string) => void;
}

type ProfileFilter = 'all' | 'changes' | 'null_spikes' | 'type_shifts';

const STATUS_BADGES: Record<ColumnProfileDiff['status'], { label: string; className: string }> = {
  matched: {
    label: 'MATCH',
    className: 'border-line bg-panel-alt text-ink-subtle',
  },
  added: {
    label: 'ADDED',
    className: 'border-emerald-500/35 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  },
  removed: {
    label: 'REMOVED',
    className: 'border-rose-500/35 bg-rose-500/15 text-rose-600 dark:text-rose-400',
  },
  type_changed: {
    label: 'TYPE SHIFT',
    className: 'border-violet-500/35 bg-violet-500/15 text-violet-600 dark:text-violet-400',
  },
};

export function SchemaProfileTab({
  profileDiffs,
  alerts,
  keyColumns,
  onFilterColumnInDiff,
}: SchemaProfileTabProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ProfileFilter>('all');

  const keySet = useMemo(() => new Set(keyColumns), [keyColumns]);

  const filteredProfiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profileDiffs.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (filter === 'changes') {
        return (
          p.status !== 'matched' ||
          p.isNullSpike ||
          (p.changedCellCount !== null && p.changedCellCount > 0)
        );
      }
      if (filter === 'null_spikes') return p.isNullSpike;
      if (filter === 'type_shifts') return p.status === 'type_changed';
      return true;
    });
  }, [profileDiffs, search, filter]);

  return (
    <div className="space-y-4">
      {alerts.length > 0 && (
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {alerts.map((alert, idx) => {
            const isCrit = alert.severity === 'critical';
            const isWarn = alert.severity === 'warning';
            return (
              <div
                key={`${alert.column}-${alert.title}-${idx}`}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-xs ${
                  isCrit
                    ? 'border-rose-500/35 bg-rose-500/10'
                    : isWarn
                      ? 'border-amber-500/35 bg-amber-500/10'
                      : 'border-sky-500/30 bg-sky-500/10'
                }`}
              >
                {isCrit ? (
                  <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                ) : isWarn ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                ) : (
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                    <span>{alert.title}</span>
                    <code className="rounded bg-black/10 px-1.5 py-0.5 font-data text-[11px] dark:bg-white/10">
                      {alert.column}
                    </code>
                  </div>
                  <p className="mt-0.5 text-ink-muted">{alert.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ['all', `All (${profileDiffs.length})`],
              ['changes', 'Changes Only'],
              ['null_spikes', 'NULL Spikes'],
              ['type_shifts', 'Type Shifts'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              className={`cursor-pointer rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
                filter === id
                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                  : 'border-line bg-panel text-ink-subtle hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-subtle" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter columns..."
            className="w-full rounded-lg border border-line bg-panel py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-subtle focus:border-amber-500 focus:outline-none"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-line bg-panel-alt/80 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                <th className="px-4 py-3">Column</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">NULL Rate (Old → New)</th>
                <th className="px-3 py-3">Distinct (Approx)</th>
                <th className="px-3 py-3">Distribution / Mean</th>
                <th className="px-4 py-3 text-right">Changed Cells</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filteredProfiles.map((p) => {
                const badge = STATUS_BADGES[p.status];
                const isKey = keySet.has(p.name);
                const canJumpToDiff =
                  !isKey && p.changedCellCount !== null && p.changedCellCount > 0;
                const oldNull = p.oldStats?.nullPercentage ?? null;
                const newNull = p.newStats?.nullPercentage ?? null;

                return (
                  <tr
                    key={p.name}
                    className={`transition hover:bg-panel-alt/50 ${
                      p.status === 'removed'
                        ? 'bg-rose-500/[0.04]'
                        : p.status === 'added'
                          ? 'bg-emerald-500/[0.04]'
                          : p.status === 'type_changed'
                            ? 'bg-violet-500/[0.05]'
                            : p.isNullSpike
                              ? 'bg-amber-500/[0.05]'
                              : ''
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        {isKey && (
                          <span title="Primary / Composite Key">
                            <KeyRound className="h-3.5 w-3.5 text-amber-500" />
                          </span>
                        )}
                        <span className="font-data font-semibold text-ink">{p.name}</span>
                      </div>
                    </td>

                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </td>

                    <td className="px-3 py-3 font-data">
                      {p.status === 'type_changed' ? (
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[11px] text-rose-600 line-through dark:text-rose-400">
                            {p.oldType}
                          </span>
                          <ArrowRight className="h-3 w-3 text-ink-subtle" />
                          <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-violet-600 dark:text-violet-400">
                            {p.newType}
                          </span>
                        </div>
                      ) : (
                        <span className="text-ink-muted">{p.newType ?? p.oldType}</span>
                      )}
                    </td>

                    <td className="px-3 py-3">
                      <div className="min-w-[160px] space-y-1">
                        <div className="flex items-center justify-between gap-2 font-data tabular-nums">
                          <span>
                            {oldNull !== null ? `${oldNull.toFixed(1)}%` : '—'}{' '}
                            <span className="text-ink-subtle">→</span>{' '}
                            {newNull !== null ? `${newNull.toFixed(1)}%` : '—'}
                          </span>
                          {p.nullDeltaPp !== null && Math.abs(p.nullDeltaPp) >= 0.05 && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                p.isNullSpike
                                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400'
                                  : 'bg-panel-alt text-ink-subtle'
                              }`}
                            >
                              {p.nullDeltaPp > 0 ? '+' : ''}
                              {p.nullDeltaPp.toFixed(1)}pp
                            </span>
                          )}
                        </div>
                        <div className="flex flex-col gap-0.5">
                          <div className="h-1 w-full overflow-hidden rounded-full bg-panel-alt">
                            <div
                              className="h-full rounded-full bg-slate-400/70"
                              style={{ width: `${Math.min(100, oldNull ?? 0)}%` }}
                            />
                          </div>
                          <div className="h-1 w-full overflow-hidden rounded-full bg-panel-alt">
                            <div
                              className={`h-full rounded-full ${
                                p.isNullSpike ? 'bg-amber-500' : 'bg-sky-500/80'
                              }`}
                              style={{ width: `${Math.min(100, newNull ?? 0)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="px-3 py-3 font-data tabular-nums">
                      <div>
                        <span className="text-ink-subtle">
                          {p.oldStats?.approxUnique !== null && p.oldStats?.approxUnique !== undefined
                            ? formatNumber(Math.round(p.oldStats.approxUnique))
                            : '—'}
                        </span>
                        <span className="mx-1 text-ink-subtle">→</span>
                        <span className="text-ink">
                          {p.newStats?.approxUnique !== null && p.newStats?.approxUnique !== undefined
                            ? formatNumber(Math.round(p.newStats.approxUnique))
                            : '—'}
                        </span>
                      </div>
                      {p.uniqueDelta !== null && p.uniqueDelta !== 0 && (
                        <div className="text-[10px] text-ink-subtle">
                          {p.uniqueDelta > 0 ? '+' : ''}
                          {formatNumber(p.uniqueDelta)}
                        </div>
                      )}
                    </td>

                    <td className="px-3 py-3 font-data tabular-nums">
                      {p.isNumeric ? (
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] text-ink-subtle uppercase">avg</span>
                            <span>{formatCompactNumber(p.oldStats?.avg ?? null)}</span>
                            <span className="text-ink-subtle">→</span>
                            <span className="font-medium text-ink">
                              {formatCompactNumber(p.newStats?.avg ?? null)}
                            </span>
                            {p.avgDeltaPct !== null && Math.abs(p.avgDeltaPct) >= 0.5 && (
                              <span
                                className={`text-[10px] ${
                                  Math.abs(p.avgDeltaPct) >= 15
                                    ? 'text-amber-500'
                                    : 'text-ink-subtle'
                                }`}
                              >
                                ({p.avgDeltaPct > 0 ? '+' : ''}
                                {p.avgDeltaPct.toFixed(1)}%)
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-ink-subtle">
                            p50: {formatCompactNumber(p.oldStats?.q50 ?? null)} →{' '}
                            {formatCompactNumber(p.newStats?.q50 ?? null)} · min/max:{' '}
                            {p.newStats?.min ?? p.oldStats?.min ?? '—'} ..{' '}
                            {p.newStats?.max ?? p.oldStats?.max ?? '—'}
                          </div>
                        </div>
                      ) : (
                        <div className="max-w-[220px] truncate text-[11px] text-ink-subtle">
                          {p.newStats?.min ?? p.oldStats?.min ?? '—'} ..{' '}
                          {p.newStats?.max ?? p.oldStats?.max ?? '—'}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 text-right font-data tabular-nums">
                      {isKey ? (
                        <span className="text-[11px] text-ink-subtle">key</span>
                      ) : canJumpToDiff ? (
                        <button
                          type="button"
                          onClick={() => onFilterColumnInDiff(p.name)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-600 transition hover:bg-amber-500/25 dark:text-amber-400"
                        >
                          <span>{formatNumber(p.changedCellCount!)}</span>
                          <span aria-hidden>→</span>
                        </button>
                      ) : (
                        <span className="text-ink-subtle">
                          {p.changedCellCount !== null ? formatNumber(p.changedCellCount) : '—'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}

              {filteredProfiles.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-ink-subtle">
                    No columns match the active filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
