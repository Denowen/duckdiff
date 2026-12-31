import { useState, useRef, useEffect } from 'react';
import { ShieldCheck, Sparkles, Sun, Moon, Loader2, Lock } from 'lucide-react';

interface HeaderProps {
  duckdbVersion: string | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onLoadDemo: () => void;
  isBusy: boolean;
  hasComparison: boolean;
}

export function Header({
  duckdbVersion,
  theme,
  onToggleTheme,
  onLoadDemo,
  isBusy,
  hasComparison,
}: HeaderProps) {
  const [shieldOpen, setShieldOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shieldOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShieldOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [shieldOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-panel/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <img
            src="./favicon.svg"
            alt="duckdiff logo"
            className="h-9 w-9 shrink-0 rounded-lg shadow-sm"
          />
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg font-bold tracking-tight text-ink">duckdiff</span>
              <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-amber-500 uppercase">
                v0.1
              </span>
            </div>
            <p className="text-xs text-ink-subtle">
              Local-First CSV, Parquet &amp; JSONL Diff + Schema Profiler
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative" ref={popoverRef}>
            <button
              type="button"
              onClick={() => setShieldOpen((prev) => !prev)}
              className="flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-600 transition hover:bg-emerald-500/20 dark:text-emerald-400"
              aria-expanded={shieldOpen}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Local-Only</span>
              <span className="hidden text-emerald-600/70 sm:inline dark:text-emerald-400/70">
                · 0 bytes uploaded
              </span>
            </button>

            {shieldOpen && (
              <div className="absolute right-0 mt-2 w-80 rounded-xl border border-line bg-panel p-4 shadow-xl">
                <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-ink">
                  <Lock className="h-4 w-4 text-emerald-500" />
                  Privacy &amp; Security Architecture
                </div>
                <p className="mb-3 text-xs leading-relaxed text-ink-subtle">
                  Your files never leave this browser tab. All parsing, joins, profiling, and
                  exports run locally inside a sandboxed Web Worker.
                </p>
                <dl className="space-y-2 border-t border-line pt-3 text-xs">
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-subtle">SQL Engine</dt>
                    <dd className="font-data font-medium text-ink">
                      DuckDB-Wasm {duckdbVersion ?? 'ready on load'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-subtle">File Access</dt>
                    <dd className="font-data font-medium text-ink">Zero-copy FileReader</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-subtle">Production CSP</dt>
                    <dd className="font-data font-medium text-emerald-600 dark:text-emerald-400">
                      connect-src &apos;self&apos; blob:
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-subtle">External CDNs</dt>
                    <dd className="font-medium text-ink">None (WASM self-bundled)</dd>
                  </div>
                </dl>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onLoadDemo}
            disabled={isBusy}
            className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${
              hasComparison
                ? 'border border-line bg-panel-alt text-ink hover:border-amber-500/50 hover:text-amber-500'
                : 'bg-amber-500 text-slate-950 shadow-sm hover:bg-amber-400'
            }`}
          >
            {isBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>{hasComparison ? 'Reload Demo' : 'Try 10K-Row Demo'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-line bg-panel-alt text-ink-muted transition hover:text-ink"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <a
            href="https://github.com/Denowen/duckdiff"
            target="_blank"
            rel="noreferrer"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-line bg-panel-alt px-2.5 text-xs font-medium text-ink-muted transition hover:text-ink"
            aria-label="View source on GitHub"
          >
            <svg
              viewBox="0 0 24 24"
              fill="currentColor"
              className="h-4 w-4"
              aria-hidden="true"
            >
              <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z" />
            </svg>
            <span className="hidden sm:inline">GitHub</span>
          </a>
        </div>
      </div>
    </header>
  );
}
