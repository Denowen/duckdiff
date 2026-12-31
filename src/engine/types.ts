export type FileFormat = 'csv' | 'tsv' | 'parquet' | 'jsonl' | 'json';

export interface DatasetMeta {
  file: File;
  name: string;
  format: FileFormat;
  sizeBytes: number;
  rowCount: number;
  columnCount: number;
  virtualPath: string;
  sampled: boolean;
}

export interface ColumnSchema {
  name: string;
  type: string;
  nullable?: boolean;
}

export interface ColumnStats {
  name: string;
  type: string;
  min: string | null;
  max: string | null;
  approxUnique: number | null;
  avg: number | null;
  std: number | null;
  q25: string | null;
  q50: number | null;
  q75: string | null;
  count: number;
  nullPercentage: number;
}

export type ColumnDiffStatus = 'matched' | 'added' | 'removed' | 'type_changed';

export interface ColumnProfileDiff {
  name: string;
  status: ColumnDiffStatus;
  oldType: string | null;
  newType: string | null;
  oldStats: ColumnStats | null;
  newStats: ColumnStats | null;
  nullDeltaPp: number | null;
  uniqueDelta: number | null;
  avgDeltaPct: number | null;
  changedCellCount: number | null;
  isNullSpike: boolean;
  isNumeric: boolean;
}

export type AlertSeverity = 'critical' | 'warning' | 'info';

export interface SchemaAlert {
  severity: AlertSeverity;
  column: string;
  title: string;
  detail: string;
}

export interface KeyCandidate {
  column: string;
  uniqueRatioOld: number;
  uniqueRatioNew: number;
  nullCountOld: number;
  nullCountNew: number;
  score: number;
}

export type DiffStatus = 'added' | 'removed' | 'modified' | 'unchanged';

export interface DiffSummary {
  addedCount: number;
  removedCount: number;
  modifiedCount: number;
  unchangedCount: number;
  totalOld: number;
  totalNew: number;
  keyColumns: string[];
  duplicateKeysOld: number;
  duplicateKeysNew: number;
  numericTolerance: number;
  executionMs: number;
  sampleMode: boolean;
}

export interface DiffRow {
  rowIndex: number;
  status: DiffStatus;
  changedCols: string[];
  keyValues: Record<string, string | null>;
  oldValues: Record<string, string | null>;
  newValues: Record<string, string | null>;
}

export type StatusFilter = 'all_changes' | DiffStatus;

export interface DiffQueryOptions {
  statusFilter: StatusFilter;
  changedColumnFilter: string | null;
  customWhereSql: string;
  limit: number;
  offset: number;
}

export interface LoadedComparison {
  oldMeta: DatasetMeta;
  newMeta: DatasetMeta;
  oldSchema: ColumnSchema[];
  newSchema: ColumnSchema[];
  profileDiffs: ColumnProfileDiff[];
  alerts: SchemaAlert[];
  keyCandidates: KeyCandidate[];
  suggestedKeys: string[];
}

export interface DiffRunResult {
  summary: DiffSummary;
  changedCellCounts: Record<string, number>;
  profileDiffs: ColumnProfileDiff[];
}

export interface DiffPageResult {
  rows: DiffRow[];
  totalMatching: number;
  queryError?: string;
}
