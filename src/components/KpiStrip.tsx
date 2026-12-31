import { PlusCircle, MinusCircle, PencilLine, AlertTriangle, Gauge } from 'lucide-react';
import type { DiffSummary, SchemaAlert, StatusFilter } from '../engine/types.ts';
import { formatDuration, formatNumber } from '../utils/fileFormat.ts';

interface KpiStripProps {
  summary: DiffSummary;
  alerts: SchemaAlert[];
  onSelectStatus: (status: StatusFilter) => void;
  onOpenSchemaTab: () => void;
}

export function KpiStrip({
  summary,
  alerts,
  onSelectStatus,
  onOpenSchemaTab,
}: KpiStripProps) {
  const criticalCount = alerts.filter((a) => a.severity === 'critical').length;
  const warningCount = alerts.filter((a) => a.severity === 'warning').length;

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <button
        type="button"
        onClick={() => onSelectStatus('added')}
        className="group cursor-pointer rounded-xl border border-line bg-panel p-3.5 text-left transition hover:border-emerald-500/50"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-ink-subtle">Added Rows</span>
          <PlusCircle className="h-4 w-4 text-emerald-500" />
        </div>
        <div className="mt-1.5 font-data text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
          +{formatNumber(summary.addedCount)}
        </div>
        <div className="mt-0.5 text-[11px] text-ink-subtle group-hover:text-emerald-500">
          View added rows →
        </div>
      </button>

      <button
        type="button"
        onClick={() => onSelectStatus('removed')}
        className="group cursor-pointer rounded-xl border border-line bg-panel p-3.5 text-left transition hover:border-rose-500/50"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-ink-subtle">Removed Rows</span>
          <MinusCircle className="h-4 w-4 text-rose-500" />
        </div>
        <div className="mt-1.5 font-data text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
          -{formatNumber(summary.removedCount)}
        </div>
        <div className="mt-0.5 text-[11px] text-ink-subtle group-hover:text-rose-500">
          View removed rows →
        </div>
      </button>

      <button
        type="button"
        onClick={() => onSelectStatus('modified')}
        className="group cursor-pointer rounded-xl border border-line bg-panel p-3.5 text-left transition hover:border-amber-500/50"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-ink-subtle">Modified Rows</span>
          <PencilLine className="h-4 w-4 text-amber-500" />
        </div>
        <div className="mt-1.5 font-data text-2xl font-bold tabular-nums text-amber-600 dark:text-amber-400">
          ~{formatNumber(summary.modifiedCount)}
        </div>
        <div className="mt-0.5 text-[11px] text-ink-subtle group-hover:text-amber-500">
          {summary.numericTolerance > 0
            ? `Tolerance: ±${summary.numericTolerance}`
            : 'Inspect changed cells →'}
        </div>
      </button>

      <button
        type="button"
        onClick={onOpenSchemaTab}
        className="group cursor-pointer rounded-xl border border-line bg-panel p-3.5 text-left transition hover:border-violet-500/50"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-ink-subtle">Schema Alerts</span>
          <AlertTriangle
            className={`h-4 w-4 ${
              criticalCount > 0
                ? 'text-rose-500'
                : warningCount > 0
                  ? 'text-amber-500'
                  : 'text-violet-500'
            }`}
          />
        </div>
        <div className="mt-1.5 font-data text-2xl font-bold tabular-nums text-ink">
          {alerts.length}
        </div>
        <div className="mt-0.5 text-[11px] text-ink-subtle group-hover:text-violet-500">
          {criticalCount > 0 || warningCount > 0
            ? `${criticalCount} critical · ${warningCount} warn`
            : 'No breaking shifts'}
        </div>
      </button>

      <div className="col-span-2 rounded-xl border border-line bg-panel p-3.5 sm:col-span-1">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-ink-subtle">Engine Time</span>
          <Gauge className="h-4 w-4 text-sky-500" />
        </div>
        <div className="mt-1.5 font-data text-2xl font-bold tabular-nums text-ink">
          {formatDuration(summary.executionMs)}
        </div>
        <div className="mt-0.5 text-[11px] tabular-nums text-ink-subtle">
          {formatNumber(summary.unchangedCount)} unchanged
        </div>
      </div>
    </div>
  );
}
