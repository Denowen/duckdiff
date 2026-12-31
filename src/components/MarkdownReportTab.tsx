import { Check, Copy, Download } from 'lucide-react';

interface MarkdownReportTabProps {
  markdown: string;
  copied: boolean;
  onCopy: () => void;
  onDownload: () => void;
}

export function MarkdownReportTab({
  markdown,
  copied,
  onCopy,
  onDownload,
}: MarkdownReportTabProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-panel px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">PR-Ready Markdown Summary</h2>
          <p className="text-xs text-ink-subtle">
            Paste directly into GitHub pull requests, Slack, Notion, or incident postmortems.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCopy}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-400"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy Markdown</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onDownload}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-panel-alt px-3 py-1.5 text-xs font-medium text-ink transition hover:border-amber-500/50"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download .md</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-panel">
        <pre className="max-h-[560px] overflow-auto p-5 font-data text-xs leading-relaxed text-ink-muted">
          <code>{markdown}</code>
        </pre>
      </div>
    </div>
  );
}
