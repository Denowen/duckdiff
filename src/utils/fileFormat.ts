import type { FileFormat } from '../engine/types.ts';

export const SUPPORTED_EXTENSIONS = [
  '.csv',
  '.tsv',
  '.parquet',
  '.pq',
  '.jsonl',
  '.ndjson',
  '.json',
] as const;

export const ACCEPT_ATTRIBUTE = SUPPORTED_EXTENSIONS.join(',');

export const LARGE_FILE_THRESHOLD_BYTES = 150 * 1024 * 1024; // 150 MB
export const SAMPLE_ROW_LIMIT = 100_000;

export function detectFileFormat(fileName: string): FileFormat | null {
  const lower = fileName.trim().toLowerCase();
  if (lower.endsWith('.parquet') || lower.endsWith('.pq')) return 'parquet';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.tsv')) return 'tsv';
  if (lower.endsWith('.jsonl') || lower.endsWith('.ndjson')) return 'jsonl';
  if (lower.endsWith('.json')) return 'json';
  return null;
}

export function getVirtualExtension(format: FileFormat): string {
  switch (format) {
    case 'parquet':
      return 'parquet';
    case 'csv':
      return 'csv';
    case 'tsv':
      return 'tsv';
    case 'jsonl':
      return 'jsonl';
    case 'json':
      return 'json';
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx += 1;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unitIdx]}`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}
