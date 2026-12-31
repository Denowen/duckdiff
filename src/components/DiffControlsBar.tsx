import { useState, useRef, useEffect } from 'react';
import {
  KeyRound,
  ChevronDown,
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileText,
  SlidersHorizontal,
  Loader2,
} from 'lucide-react';
import type { DiffSummary, KeyCandidate } from '../engine/types.ts';
import { isPositionalKey, ROW_INDEX_KEY } from '../engine/sqlBuilder.ts';

interface DiffControlsBarProps {
  keyCandidates: KeyCandidate[];
  selectedKeys: string[];
  onChangeKeys: (keys: string[]) => void;
  numericTolerance: number;
  onChangeTolerance: (tol: number) => void;
  summary: DiffSummary | null;
  isRunningDiff: boolean;
  onCopyMarkdown: () => void;
  onDownloadMarkdown: () => void;
  onExportFile: (format: 'csv' | 'parquet') => void;
  isExporting: boolean;
  markdownCopied: boolean;
}

const TOLERANCE_PRESETS = [0, 0.001, 0.01, 0.1];

export function DiffControlsBar({
  keyCandidates,
  selectedKeys,
  onChangeKeys,
  numericTolerance,
  onChangeTolerance,
  summary,
  isRunningDiff,
  onCopyMarkdown,
  onDownloadMarkdown,
  onExportFile,
  isExporting,
  markdownCopied,
}: DiffControlsBarProps) {
  const [keyMenuOpen, setKeyMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [customTol, setCustomTol] = useState(String(numericTolerance));

  const keyRef = useRef<HTMLDivElement>(null);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCustomTol(String(numericTolerance));
  }, [numericTolerance]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (keyRef.current && !keyRef.current.contains(e.target as Node)) {
        setKeyMenuOpen(false);
      }
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const positionalActive = isPositionalKey(selectedKeys);

  const toggleKey = (col: string) => {
    if (positionalActive) {
      onChangeKeys([col]);
      return;
    }
    if (selectedKeys.includes(col)) {
      if (selectedKeys.length === 1) return; // keep at least one key
      onChangeKeys(selectedKeys.filter((k) => k !== col));
    } else {
      onChangeKeys([...selectedKeys, col]);
    }
  };

  const applyCustomTolerance = () => {
    const parsed = Number.parseFloat(customTol);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onChangeTolerance(parsed);
    } else {
      setCustomTol(String(numericTolerance));
    }
  };

  const hasDuplicates =
    (summary?.duplicateKeysOld ?? 0) > 0 || (summary?.duplicateKeysNew ?? 0) > 0;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        {/* Primary / Composite Key Picker */}
        <div className="relative" ref={keyRef}>
          <button
            type="button"
            onClick={() => setKeyMenuOpen((o) => !o)}
            className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-panel-alt px-3 py-1.5 text-xs font-medium text-ink transition hover:border-amber-500/50"
          >
            <KeyRound className="h-3.5 w-3.5 text-amber-500" />
            <span className="text-ink-subtle">Key:</span>
            <span className="font-data font-semibold">
              {positionalActive ? 'Row Index (#)' : selectedKeys.join(' + ') || 'Select key'}
            </span>
            <ChevronDown className="h-3.5 w-3.5 text-ink-subtle" />
          </button>

          {keyMenuOpen && (
            <div className="absolute left-0 z-20 mt-2 w-80 rounded-xl border border-line bg-panel p-2 shadow-xl">
              <div className="px-2 py-1.5 text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                Primary or Composite Key
              </div>
              <button
                type="button"
                onClick={() => {
                  onChangeKeys([ROW_INDEX_KEY]);
                  setKeyMenuOpen(false);
                }}
                className={`mb-1 flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                  positionalActive
                    ? 'bg-amber-500/15 text-ink'
                    : 'text-ink-muted hover:bg-panel-alt hover:text-ink'
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      positionalActive
                        ? 'border-amber-500 bg-amber-500 text-slate-950'
                        : 'border-line bg-surface'
                    }`}
                  >
                    {positionalActive && <Check className="h-3 w-3 stroke-[3]" />}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold">Row Index (Positional)</div>
                    <div className="text-[10px] text-ink-subtle">
                      Match row 1 to row 1 (no key column)
                    </div>
                  </div>
                </div>
                <span className="ml-2 shrink-0 font-data text-[10px] font-medium text-ink-subtle">
                  #
                </span>
              </button>
              <div className="my-1 border-t border-line" />
              <div className="max-h-60 space-y-0.5 overflow-y-auto">
                {keyCandidates.map((cand) => {
                  const checked = selectedKeys.includes(cand.column);
                  const isPerfect =
                    cand.uniqueRatioOld === 1 &&
                    cand.uniqueRatioNew === 1 &&
                    cand.nullCountOld === 0 &&
                    cand.nullCountNew === 0;
                  return (
                    <button
                      key={cand.column}
                      type="button"
                      onClick={() => toggleKey(cand.column)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition ${
                        checked
                          ? 'bg-amber-500/15 text-ink'
                          : 'text-ink-muted hover:bg-panel-alt hover:text-ink'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            checked
                              ? 'border-amber-500 bg-amber-500 text-slate-950'
                              : 'border-line bg-surface'
                          }`}
                        >
                          {checked && <Check className="h-3 w-3 stroke-[3]" />}
                        </span>
                        <span className="truncate font-data font-medium">{cand.column}</span>
                      </div>
                      <span
                        className={`ml-2 shrink-0 text-[10px] font-medium tabular-nums ${
                          isPerfect ? 'text-emerald-500' : 'text-ink-subtle'
                        }`}
                      >
                        {isPerfect
                          ? '100% unique'
                          : `${Math.round(Math.min(cand.uniqueRatioOld, cand.uniqueRatioNew) * 100)}% uniq`}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-1.5 border-t border-line px-2 pt-2 text-[11px] text-ink-subtle">
                Select multiple columns for a composite key. Duplicate keys are tie-broken
                deterministically.
              </div>
            </div>
          )}
        </div>

        {hasDuplicates && summary && (
          <span
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400"
            title="Duplicate key values detected. Rows are paired in deterministic order."
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>
              Dup keys: {summary.duplicateKeysOld} / {summary.duplicateKeysNew}
            </span>
          </span>
        )}

        {/* Numeric Tolerance Control */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1.5 text-xs text-ink-subtle">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>Tolerance:</span>
          </div>
          <div className="flex items-center rounded-lg border border-line bg-panel-alt p-0.5">
            {TOLERANCE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeTolerance(preset)}
                className={`cursor-pointer rounded-md px-2 py-1 font-data text-[11px] font-medium transition ${
                  numericTolerance === preset
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-ink-subtle hover:text-ink'
                }`}
              >
                {preset === 0 ? 'Exact' : preset}
              </button>
            ))}
          </div>
          <input
            type="number"
            min="0"
            step="any"
            value={customTol}
            onChange={(e) => setCustomTol(e.target.value)}
            onBlur={applyCustomTolerance}
            onKeyDown={(e) => e.key === 'Enter' && applyCustomTolerance()}
            aria-label="Custom numeric tolerance"
            className="w-20 rounded-lg border border-line bg-surface px-2 py-1 font-data text-xs text-ink focus:border-amber-500 focus:outline-none"
          />
        </div>

        {isRunningDiff && (
          <span className="inline-flex items-center gap-1.5 text-xs text-amber-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Recomputing…
          </span>
        )}
      </div>

      {/* Export Actions */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCopyMarkdown}
          disabled={!summary}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {markdownCopied ? (
            <>
              <Check className="h-3.5 w-3.5" />
              <span>Copied PR Markdown</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy PR Markdown</span>
            </>
          )}
        </button>

        <div className="relative" ref={exportRef}>
          <button
            type="button"
            onClick={() => setExportMenuOpen((o) => !o)}
            disabled={!summary || isExporting}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-panel-alt px-3 py-1.5 text-xs font-medium text-ink transition hover:border-amber-500/50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isExporting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            <span>Export</span>
            <ChevronDown className="h-3.5 w-3.5 text-ink-subtle" />
          </button>

          {exportMenuOpen && (
            <div className="absolute right-0 z-20 mt-2 w-52 rounded-xl border border-line bg-panel p-1.5 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportFile('csv');
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition hover:bg-panel-alt"
              >
                <Download className="h-3.5 w-3.5 text-emerald-500" />
                <span>Download Diff CSV</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  onExportFile('parquet');
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition hover:bg-panel-alt"
              >
                <Download className="h-3.5 w-3.5 text-sky-500" />
                <span>Download Parquet (ZSTD)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExportMenuOpen(false);
                  onDownloadMarkdown();
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-ink transition hover:bg-panel-alt"
              >
                <FileText className="h-3.5 w-3.5 text-amber-500" />
                <span>Download Report (.md)</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
