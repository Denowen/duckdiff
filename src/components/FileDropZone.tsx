import { useRef, useState } from 'react';
import {
  UploadCloud,
  ArrowLeftRight,
  FileSpreadsheet,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import type { DatasetMeta } from '../engine/types.ts';
import {
  ACCEPT_ATTRIBUTE,
  formatBytes,
  formatNumber,
  LARGE_FILE_THRESHOLD_BYTES,
} from '../utils/fileFormat.ts';

interface DropSlotProps {
  label: string;
  accent: 'slate' | 'amber';
  file: File | null;
  meta: DatasetMeta | null;
  onSelectFile: (file: File) => void;
  disabled: boolean;
}

const FORMAT_BADGE_STYLES: Record<string, string> = {
  parquet: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30',
  csv: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
  tsv: 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/30',
  jsonl: 'bg-violet-500/15 text-violet-600 dark:text-violet-400 border-violet-500/30',
  json: 'bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30',
};

function DropSlot({ label, accent, file, meta, onSelectFile, disabled }: DropSlotProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (disabled) return;
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      onSelectFile(dropped);
    }
  };

  const handlePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (picked) {
      onSelectFile(picked);
      e.target.value = '';
    }
  };

  const formatKey = meta?.format ?? file?.name.split('.').pop()?.toLowerCase() ?? '';
  const badgeStyle =
    FORMAT_BADGE_STYLES[formatKey] ?? 'bg-panel-alt text-ink-muted border-line';
  const isLarge = (file?.size ?? 0) >= LARGE_FILE_THRESHOLD_BYTES;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      onClick={() => !disabled && !file && inputRef.current?.click()}
      role={file ? undefined : 'button'}
      tabIndex={file ? -1 : 0}
      onKeyDown={(e) => {
        if (!file && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      className={`relative flex min-h-[104px] flex-1 flex-col justify-center rounded-xl border-2 border-dashed p-4 transition ${
        dragging
          ? 'border-amber-500 bg-amber-500/10'
          : file
            ? 'border-solid border-line bg-panel'
            : accent === 'amber'
              ? 'cursor-pointer border-line bg-panel hover:border-amber-500/60 hover:bg-panel-alt/60'
              : 'cursor-pointer border-line bg-panel hover:border-sky-500/60 hover:bg-panel-alt/60'
      } ${disabled ? 'opacity-70' : ''}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        onChange={handlePick}
        className="hidden"
        disabled={disabled}
      />

      {file ? (
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-2">
              <span className="text-[11px] font-semibold tracking-wider text-ink-subtle uppercase">
                {label}
              </span>
              {meta && (
                <span
                  className={`rounded border px-1.5 py-0.5 font-data text-[10px] font-semibold uppercase ${badgeStyle}`}
                >
                  {meta.format}
                </span>
              )}
              {meta?.sampled && (
                <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-500">
                  SAMPLED
                </span>
              )}
              {isLarge && (
                <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-500">
                  <AlertTriangle className="h-3 w-3" />
                  &gt;150 MB
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-ink-subtle" />
              <span className="truncate font-data text-sm font-semibold text-ink" title={file.name}>
                {file.name}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums text-ink-subtle">
              <span>{formatBytes(file.size)}</span>
              {meta && (
                <>
                  <span>·</span>
                  <span>{formatNumber(meta.rowCount)} rows</span>
                  <span>·</span>
                  <span>{meta.columnCount} cols</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              inputRef.current?.click();
            }}
            disabled={disabled}
            className="flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-panel-alt px-2.5 py-1.5 text-xs font-medium text-ink-muted transition hover:text-ink disabled:cursor-not-allowed"
            title={`Replace ${label}`}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Replace</span>
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3.5">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              accent === 'amber'
                ? 'bg-amber-500/10 text-amber-500'
                : 'bg-sky-500/10 text-sky-500'
            }`}
          >
            <UploadCloud className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold tracking-wider text-ink-subtle uppercase">
              {label}
            </div>
            <div className="mt-0.5 text-sm font-medium text-ink">
              Drop file or <span className="text-amber-500 underline decoration-amber-500/50 underline-offset-2">browse</span>
            </div>
            <div className="mt-0.5 text-[11px] text-ink-subtle">
              CSV, TSV, Parquet, JSONL, JSON
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

interface FileDropZoneProps {
  oldFile: File | null;
  newFile: File | null;
  oldMeta: DatasetMeta | null;
  newMeta: DatasetMeta | null;
  onSelectOldFile: (file: File) => void;
  onSelectNewFile: (file: File) => void;
  onSwap: () => void;
  sampleMode: boolean;
  onToggleSampleMode: (next: boolean) => void;
  disabled: boolean;
}

export function FileDropZone({
  oldFile,
  newFile,
  oldMeta,
  newMeta,
  onSelectOldFile,
  onSelectNewFile,
  onSwap,
  sampleMode,
  onToggleSampleMode,
  disabled,
}: FileDropZoneProps) {
  const hasLargeFile =
    (oldFile?.size ?? 0) >= LARGE_FILE_THRESHOLD_BYTES ||
    (newFile?.size ?? 0) >= LARGE_FILE_THRESHOLD_BYTES;

  return (
    <div className="space-y-3">
      <div className="flex flex-col items-stretch gap-3 md:flex-row md:items-center">
        <DropSlot
          label="Baseline (Old)"
          accent="slate"
          file={oldFile}
          meta={oldMeta}
          onSelectFile={onSelectOldFile}
          disabled={disabled}
        />

        <button
          type="button"
          onClick={onSwap}
          disabled={disabled || (!oldFile && !newFile)}
          className="mx-auto flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-line bg-panel text-ink-muted shadow-sm transition hover:border-amber-500/60 hover:text-amber-500 disabled:cursor-not-allowed disabled:opacity-40 md:mx-0"
          title="Swap Baseline and Target files"
          aria-label="Swap Baseline and Target files"
        >
          <ArrowLeftRight className="h-4 w-4" />
        </button>

        <DropSlot
          label="Target (New)"
          accent="amber"
          file={newFile}
          meta={newMeta}
          onSelectFile={onSelectNewFile}
          disabled={disabled}
        />
      </div>

      {(hasLargeFile || sampleMode) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>
              {hasLargeFile
                ? 'One or more files exceed 150 MB. Browser WASM memory is limited — Sample Mode reads the first 100,000 rows per file.'
                : 'Sample Mode is active — reading only the first 100,000 rows from each file.'}
            </span>
          </div>
          <label className="flex cursor-pointer items-center gap-2 font-medium text-ink">
            <input
              type="checkbox"
              checked={sampleMode}
              onChange={(e) => onToggleSampleMode(e.target.checked)}
              disabled={disabled}
              className="h-3.5 w-3.5 accent-amber-500"
            />
            <span>Sample Mode (100K rows)</span>
          </label>
        </div>
      )}
    </div>
  );
}
