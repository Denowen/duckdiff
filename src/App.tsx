import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  FileText,
  GitCompareArrows,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { Header } from './components/Header.tsx';
import { FileDropZone } from './components/FileDropZone.tsx';
import { EmptyHero } from './components/EmptyHero.tsx';
import { DiffControlsBar } from './components/DiffControlsBar.tsx';
import { KpiStrip } from './components/KpiStrip.tsx';
import { SchemaProfileTab } from './components/SchemaProfileTab.tsx';
import { RowDiffTab } from './components/RowDiffTab.tsx';
import { RowInspectorDrawer } from './components/RowInspectorDrawer.tsx';
import { MarkdownReportTab } from './components/MarkdownReportTab.tsx';
import { diffRunner } from './engine/diffRunner.ts';
import { ROW_INDEX_KEY } from './engine/sqlBuilder.ts';
import type {
  ColumnProfileDiff,
  DiffRow,
  DiffSummary,
  LoadedComparison,
  StatusFilter,
} from './engine/types.ts';
import { generateDemoDataset } from './demo/generateDemoDataset.ts';
import {
  detectFileFormat,
  LARGE_FILE_THRESHOLD_BYTES,
  SUPPORTED_EXTENSIONS,
} from './utils/fileFormat.ts';
import { generateMarkdownReport } from './utils/markdownReport.ts';

type ActiveTab = 'schema' | 'rows' | 'report';
const PAGE_SIZE = 1000;

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('duckdiff-theme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage access issues.
    }
    return 'dark';
  });

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('duckdiff-theme', theme);
    } catch {
      // Ignore storage access issues.
    }
  }, [theme]);

  const [duckdbVersion, setDuckdbVersion] = useState<string | null>(null);
  const [oldFile, setOldFile] = useState<File | null>(null);
  const [newFile, setNewFile] = useState<File | null>(null);
  const [sampleMode, setSampleMode] = useState(false);

  const [comparison, setComparison] = useState<LoadedComparison | null>(null);
  const [profileDiffs, setProfileDiffs] = useState<ColumnProfileDiff[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [numericTolerance, setNumericTolerance] = useState(0);
  const [summary, setSummary] = useState<DiffSummary | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('schema');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all_changes');
  const [changedColumnFilter, setChangedColumnFilter] = useState<string | null>(null);
  const [customWhereSql, setCustomWhereSql] = useState('');
  const [page, setPage] = useState(1);

  const [rows, setRows] = useState<DiffRow[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [queryError, setQueryError] = useState<string | undefined>(undefined);
  const [sampleReportRows, setSampleReportRows] = useState<DiffRow[]>([]);
  const [inspectedRow, setInspectedRow] = useState<DiffRow | null>(null);

  const [isLoadingFiles, setIsLoadingFiles] = useState(false);
  const [loadingMessage, setLoadingMessage] = useState('');
  const [isRunningDiff, setIsRunningDiff] = useState(false);
  const [isLoadingRows, setIsLoadingRows] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [markdownCopied, setMarkdownCopied] = useState(false);

  const loadSeqRef = useRef(0);
  const diffSeqRef = useRef(0);
  const querySeqRef = useRef(0);

  const validateFile = useCallback((file: File): boolean => {
    const fmt = detectFileFormat(file.name);
    if (!fmt) {
      setError(
        `Unsupported file "${file.name}". Please choose one of: ${SUPPORTED_EXTENSIONS.join(', ')}.`,
      );
      return false;
    }
    setError(null);
    return true;
  }, []);

  const executeComparisonLoad = useCallback(
    async (left: File, right: File, useSample: boolean) => {
      const leftFmt = detectFileFormat(left.name);
      const rightFmt = detectFileFormat(right.name);
      if (!leftFmt || !rightFmt) {
        setError('Both files must be CSV, TSV, Parquet, JSONL, or JSON.');
        return;
      }

      const seq = ++loadSeqRef.current;
      setIsLoadingFiles(true);
      setLoadingMessage('Initializing DuckDB-Wasm and profiling schemas…');
      setError(null);
      setQueryError(undefined);
      setInspectedRow(null);

      try {
        const result = await diffRunner.loadDatasets(left, leftFmt, right, rightFmt, useSample);
        if (seq !== loadSeqRef.current) return;

        setDuckdbVersion(result.duckdbVersion);
        setComparison(result.comparison);
        setProfileDiffs(result.comparison.profileDiffs);
        setSelectedKeys(result.comparison.suggestedKeys);
        setNumericTolerance(0);
        setStatusFilter('all_changes');
        setChangedColumnFilter(null);
        setCustomWhereSql('');
        setPage(1);
        setRows([]);
        setTotalMatching(0);
        setSampleReportRows([]);
        setSummary(null);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoadingFiles(false);
          setLoadingMessage('');
        }
      }
    },
    [],
  );

  // Trigger file profiling whenever both files (or sampleMode) change.
  const handleSelectOldFile = useCallback(
    (file: File) => {
      if (!validateFile(file)) return;
      const shouldSample =
        sampleMode ||
        file.size >= LARGE_FILE_THRESHOLD_BYTES ||
        (newFile?.size ?? 0) >= LARGE_FILE_THRESHOLD_BYTES;
      if (shouldSample !== sampleMode) setSampleMode(shouldSample);
      setOldFile(file);
      if (newFile) {
        void executeComparisonLoad(file, newFile, shouldSample);
      }
    },
    [validateFile, sampleMode, newFile, executeComparisonLoad],
  );

  const handleSelectNewFile = useCallback(
    (file: File) => {
      if (!validateFile(file)) return;
      const shouldSample =
        sampleMode ||
        file.size >= LARGE_FILE_THRESHOLD_BYTES ||
        (oldFile?.size ?? 0) >= LARGE_FILE_THRESHOLD_BYTES;
      if (shouldSample !== sampleMode) setSampleMode(shouldSample);
      setNewFile(file);
      if (oldFile) {
        void executeComparisonLoad(oldFile, file, shouldSample);
      }
    },
    [validateFile, sampleMode, oldFile, executeComparisonLoad],
  );

  const handleSwap = useCallback(() => {
    if (!oldFile && !newFile) return;
    const nextOld = newFile;
    const nextNew = oldFile;
    setOldFile(nextOld);
    setNewFile(nextNew);
    if (nextOld && nextNew) {
      void executeComparisonLoad(nextOld, nextNew, sampleMode);
    }
  }, [oldFile, newFile, sampleMode, executeComparisonLoad]);

  const handleToggleSampleMode = useCallback(
    (next: boolean) => {
      setSampleMode(next);
      if (oldFile && newFile) {
        void executeComparisonLoad(oldFile, newFile, next);
      }
    },
    [oldFile, newFile, executeComparisonLoad],
  );

  const handleLoadDemo = useCallback(async () => {
    setIsLoadingFiles(true);
    setLoadingMessage('Generating 10,000-row CSV vs Parquet demo inside DuckDB-Wasm…');
    setError(null);
    try {
      const { oldFile: demoOld, newFile: demoNew } = await generateDemoDataset();
      setSampleMode(false);
      setOldFile(demoOld);
      setNewFile(demoNew);
      setActiveTab('schema');
      await executeComparisonLoad(demoOld, demoNew, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setIsLoadingFiles(false);
      setLoadingMessage('');
    }
  }, [executeComparisonLoad]);

  // Run SQL diff when comparison, selected keys, or numeric tolerance changes.
  useEffect(() => {
    if (!comparison || selectedKeys.length === 0) return;

    const seq = ++diffSeqRef.current;
    setIsRunningDiff(true);
    setError(null);

    diffRunner
      .runDiff(
        selectedKeys,
        numericTolerance,
        comparison.oldSchema,
        comparison.newSchema,
        comparison.oldMeta.rowCount,
        comparison.newMeta.rowCount,
        sampleMode,
      )
      .then(async (res) => {
        if (seq !== diffSeqRef.current) return;
        setSummary(res.summary);
        setProfileDiffs(res.profileDiffs);
        setPage(1);

        // Fetch first 15 changed rows for the PR Markdown report.
        const preview = await diffRunner.queryDiffPage(
          {
            statusFilter: 'all_changes',
            changedColumnFilter: null,
            customWhereSql: '',
            limit: 15,
            offset: 0,
          },
          selectedKeys,
        );
        if (seq !== diffSeqRef.current) return;
        setSampleReportRows(preview.rows);
      })
      .catch((err) => {
        if (seq !== diffSeqRef.current) return;
        setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (seq === diffSeqRef.current) {
          setIsRunningDiff(false);
        }
      });
  }, [comparison, selectedKeys, numericTolerance, sampleMode]);

  // Query current virtual grid page whenever summary or filters change.
  useEffect(() => {
    if (!summary || selectedKeys.length === 0) return;

    const seq = ++querySeqRef.current;
    setIsLoadingRows(true);

    diffRunner
      .queryDiffPage(
        {
          statusFilter,
          changedColumnFilter,
          customWhereSql,
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
        },
        selectedKeys,
      )
      .then((res) => {
        if (seq !== querySeqRef.current) return;
        setRows(res.rows);
        setTotalMatching(res.totalMatching);
        setQueryError(res.queryError);
      })
      .finally(() => {
        if (seq === querySeqRef.current) {
          setIsLoadingRows(false);
        }
      });
  }, [summary, selectedKeys, statusFilter, changedColumnFilter, customWhereSql, page]);

  const markdownReport = useMemo(() => {
    if (!comparison || !summary) return '';
    return generateMarkdownReport({
      oldMeta: comparison.oldMeta,
      newMeta: comparison.newMeta,
      summary,
      profileDiffs,
      alerts: comparison.alerts,
      sampleRows: sampleReportRows,
    });
  }, [comparison, summary, profileDiffs, sampleReportRows]);

  const handleCopyMarkdown = useCallback(async () => {
    if (!markdownReport) return;
    try {
      await navigator.clipboard.writeText(markdownReport);
      setMarkdownCopied(true);
      setTimeout(() => setMarkdownCopied(false), 2000);
    } catch {
      setError('Could not access clipboard. Open the PR Report tab to copy manually.');
    }
  }, [markdownReport]);

  const handleDownloadMarkdown = useCallback(() => {
    if (!markdownReport) return;
    const blob = new Blob([markdownReport], { type: 'text/markdown;charset=utf-8' });
    downloadBlob(blob, 'duckdiff-report.md');
  }, [markdownReport]);

  const handleExportFile = useCallback(
    async (format: 'csv' | 'parquet') => {
      if (!summary) return;
      setIsExporting(true);
      setError(null);
      try {
        const blob = await diffRunner.exportDiff(
          format,
          {
            statusFilter,
            changedColumnFilter,
            customWhereSql,
          },
          selectedKeys,
        );
        downloadBlob(blob, `duckdiff-export.${format}`);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setIsExporting(false);
      }
    },
    [summary, statusFilter, changedColumnFilter, customWhereSql, selectedKeys],
  );

  const isBusy = isLoadingFiles || isRunningDiff;

  return (
    <div className="flex min-h-screen flex-col bg-surface text-ink">
      <Header
        duckdbVersion={duckdbVersion}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onLoadDemo={() => void handleLoadDemo()}
        isBusy={isBusy}
        hasComparison={Boolean(comparison)}
      />

      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6">
        <FileDropZone
          oldFile={oldFile}
          newFile={newFile}
          oldMeta={comparison?.oldMeta ?? null}
          newMeta={comparison?.newMeta ?? null}
          onSelectOldFile={handleSelectOldFile}
          onSelectNewFile={handleSelectNewFile}
          onSwap={handleSwap}
          sampleMode={sampleMode}
          onToggleSampleMode={handleToggleSampleMode}
          disabled={isLoadingFiles}
        />

        {error && (
          <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-600 dark:text-rose-400">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">Engine error</div>
              <p className="mt-0.5 font-data break-words">{error}</p>
            </div>
          </div>
        )}

        {isLoadingFiles && (
          <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-line bg-panel px-6 py-16 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
            <p className="mt-3 text-sm font-medium text-ink">
              {loadingMessage || 'Loading datasets into DuckDB-Wasm…'}
            </p>
            <p className="mt-1 text-xs text-ink-subtle">
              Processing locally inside your browser Web Worker. 0 bytes uploaded.
            </p>
          </div>
        )}

        {!isLoadingFiles && !comparison && (
          <EmptyHero onLoadDemo={() => void handleLoadDemo()} isBusy={isBusy} />
        )}

        {!isLoadingFiles && comparison && (
          <div className="mt-5 space-y-4">
            <DiffControlsBar
              keyCandidates={comparison.keyCandidates}
              selectedKeys={selectedKeys}
              onChangeKeys={(keys) => {
                setSelectedKeys(keys);
                setPage(1);
              }}
              numericTolerance={numericTolerance}
              onChangeTolerance={(tol) => {
                setNumericTolerance(tol);
                setPage(1);
              }}
              summary={summary}
              isRunningDiff={isRunningDiff}
              onCopyMarkdown={() => void handleCopyMarkdown()}
              onDownloadMarkdown={handleDownloadMarkdown}
              onExportFile={(fmt) => void handleExportFile(fmt)}
              isExporting={isExporting}
              markdownCopied={markdownCopied}
            />

            {summary && (
              <KpiStrip
                summary={summary}
                alerts={comparison.alerts}
                onSelectStatus={(status) => {
                  setStatusFilter(status);
                  setChangedColumnFilter(null);
                  setPage(1);
                  setActiveTab('rows');
                }}
                onOpenSchemaTab={() => setActiveTab('schema')}
              />
            )}

            {/* Main View Tabs */}
            <div className="flex flex-wrap items-center gap-1 border-b border-line">
              <button
                type="button"
                onClick={() => setActiveTab('schema')}
                className={`inline-flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  activeTab === 'schema'
                    ? 'border-amber-500 text-ink'
                    : 'border-transparent text-ink-subtle hover:text-ink'
                }`}
              >
                <BarChart3 className="h-4 w-4" />
                <span>Schema &amp; Profile</span>
                {comparison.alerts.length > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                    {comparison.alerts.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('rows')}
                className={`inline-flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  activeTab === 'rows'
                    ? 'border-amber-500 text-ink'
                    : 'border-transparent text-ink-subtle hover:text-ink'
                }`}
              >
                <GitCompareArrows className="h-4 w-4" />
                <span>Row &amp; Cell Diff</span>
                {summary && (
                  <span className="rounded-full bg-panel-alt px-1.5 py-0.5 font-data text-[10px] font-semibold tabular-nums text-ink-muted">
                    {summary.addedCount + summary.removedCount + summary.modifiedCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('report')}
                className={`inline-flex cursor-pointer items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
                  activeTab === 'report'
                    ? 'border-amber-500 text-ink'
                    : 'border-transparent text-ink-subtle hover:text-ink'
                }`}
              >
                <FileText className="h-4 w-4" />
                <span>PR Report (.md)</span>
              </button>
            </div>

            {activeTab === 'schema' && (
              <SchemaProfileTab
                profileDiffs={profileDiffs}
                alerts={comparison.alerts}
                keyColumns={selectedKeys}
                onFilterColumnInDiff={(col) => {
                  setStatusFilter('modified');
                  setChangedColumnFilter(col);
                  setPage(1);
                  setActiveTab('rows');
                }}
              />
            )}

            {activeTab === 'rows' && selectedKeys.length === 0 && (
              <div className="flex flex-col items-center justify-center rounded-xl border border-line bg-panel px-6 py-14 text-center">
                <GitCompareArrows className="h-8 w-8 text-amber-500" />
                <h2 className="mt-3 text-sm font-semibold text-ink">
                  No common columns found to join rows
                </h2>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-subtle">
                  Baseline and Target do not share any column names. You can inspect schema
                  differences in <span className="font-medium text-ink">Schema &amp; Profile</span>,
                  or compare rows by line number.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedKeys([ROW_INDEX_KEY]);
                    setPage(1);
                  }}
                  className="mt-4 cursor-pointer rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
                >
                  Compare by Row Index (#)
                </button>
              </div>
            )}

            {activeTab === 'rows' && summary && selectedKeys.length > 0 && (
              <RowDiffTab
                summary={summary}
                profileDiffs={profileDiffs}
                keyColumns={selectedKeys}
                statusFilter={statusFilter}
                onChangeStatusFilter={(status) => {
                  setStatusFilter(status);
                  setPage(1);
                }}
                changedColumnFilter={changedColumnFilter}
                onChangeColumnFilter={(col) => {
                  setChangedColumnFilter(col);
                  setPage(1);
                }}
                customWhereSql={customWhereSql}
                onApplyCustomWhere={(sql) => {
                  setCustomWhereSql(sql);
                  setPage(1);
                }}
                rows={rows}
                totalMatching={totalMatching}
                page={page}
                pageSize={PAGE_SIZE}
                onChangePage={setPage}
                isLoadingRows={isLoadingRows || isRunningDiff}
                queryError={queryError}
                onSelectRow={setInspectedRow}
              />
            )}

            {activeTab === 'report' && (
              <MarkdownReportTab
                markdown={markdownReport}
                copied={markdownCopied}
                onCopy={() => void handleCopyMarkdown()}
                onDownload={handleDownloadMarkdown}
              />
            )}
          </div>
        )}
      </main>

      <footer className="mt-8 border-t border-line bg-panel/60 px-4 py-4 text-xs text-ink-subtle sm:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
            <span>
              MIT Open Source · Runs 100% locally via DuckDB-Wasm · Zero telemetry or uploads
            </span>
          </div>
          <a
            href="https://github.com/Denowen/duckdiff"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-ink-muted hover:text-amber-500"
          >
            github.com/Denowen/duckdiff
          </a>
        </div>
      </footer>

      <RowInspectorDrawer
        row={inspectedRow}
        keyColumns={selectedKeys}
        profileDiffs={profileDiffs}
        onClose={() => setInspectedRow(null)}
      />
    </div>
  );
}
