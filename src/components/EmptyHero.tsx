import { ShieldCheck, Zap, GitCompareArrows, Sparkles, Loader2 } from 'lucide-react';

interface EmptyHeroProps {
  onLoadDemo: () => void;
  isBusy: boolean;
}

export function EmptyHero({ onLoadDemo, isBusy }: EmptyHeroProps) {
  return (
    <section className="mt-6 rounded-2xl border border-line bg-panel p-6 sm:p-8">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          Instant CSV, Parquet &amp; JSONL diffs{' '}
          <span className="text-amber-500">without leaving your browser.</span>
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-ink-subtle sm:text-base">
          Drop yesterday&apos;s snapshot and today&apos;s output above. duckdiff runs DuckDB-Wasm
          locally inside a Web Worker to surface schema drift, NULL rate spikes, and cell-level
          changes in seconds.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onLoadDemo}
            disabled={isBusy}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            <span>Load 10,000-Row Demo (CSV vs Parquet)</span>
          </button>
        </div>
        <p className="mt-2.5 text-xs text-ink-subtle">
          Generates a realistic cross-format dataset with +142 added, -18 removed, a column type
          shift, float rounding noise, and a NULL spike.
        </p>
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-line bg-panel-alt/60 p-4">
          <div className="mb-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <h2 className="text-sm font-semibold text-ink">Zero-Upload Privacy</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
            Safe for PII, financial exports, and production dumps. WASM assets are self-bundled
            with a strict <code className="font-data text-[11px]">connect-src &apos;self&apos;</code>{' '}
            CSP.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-panel-alt/60 p-4">
          <div className="mb-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-500">
            <Zap className="h-4 w-4" />
          </div>
          <h2 className="text-sm font-semibold text-ink">Cross-Format SQL Engine</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
            Compare <code className="font-data text-[11px]">old.csv</code> directly against{' '}
            <code className="font-data text-[11px]">new.parquet</code> or JSONL. Zero-copy file
            handles keep memory low for large files.
          </p>
        </div>

        <div className="rounded-xl border border-line bg-panel-alt/60 p-4">
          <div className="mb-2.5 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-violet-500/15 text-violet-500">
            <GitCompareArrows className="h-4 w-4" />
          </div>
          <h2 className="text-sm font-semibold text-ink">Profiler + PR-Ready Reports</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-subtle">
            Catch type shifts, NULL spikes, and float tolerance noise immediately. Export diffs as
            CSV, ZSTD Parquet, or GitHub PR Markdown.
          </p>
        </div>
      </div>
    </section>
  );
}
