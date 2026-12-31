import { describe, expect, it } from 'vitest';
import { generateMarkdownReport } from '../src/utils/markdownReport.ts';
import type { ColumnProfileDiff, DatasetMeta, DiffRow, DiffSummary, SchemaAlert } from '../src/engine/types.ts';

describe('markdownReport', () => {
  it('generates a PR-ready markdown summary with alerts, drift, and sample rows', () => {
    const oldMeta: DatasetMeta = {
      file: new File(['a'], 'orders_old.csv'),
      name: 'orders_old.csv',
      format: 'csv',
      sizeBytes: 1024,
      rowCount: 10000,
      columnCount: 5,
      virtualPath: 'old_1.csv',
      sampled: false,
    };
    const newMeta: DatasetMeta = {
      file: new File(['b'], 'orders_new.parquet'),
      name: 'orders_new.parquet',
      format: 'parquet',
      sizeBytes: 512,
      rowCount: 10124,
      columnCount: 5,
      virtualPath: 'new_1.parquet',
      sampled: false,
    };
    const summary: DiffSummary = {
      addedCount: 142,
      removedCount: 18,
      modifiedCount: 64,
      unchangedCount: 9918,
      totalOld: 10000,
      totalNew: 10124,
      keyColumns: ['order_id'],
      duplicateKeysOld: 0,
      duplicateKeysNew: 0,
      numericTolerance: 0.001,
      executionMs: 123,
      sampleMode: false,
    };
    const alerts: SchemaAlert[] = [
      {
        severity: 'critical',
        column: 'shipping_zip',
        title: 'Data type shift',
        detail: 'Changed from BIGINT to VARCHAR.',
      },
      {
        severity: 'warning',
        column: 'discount',
        title: 'NULL rate spike',
        detail: '2.0% → 19.0% (+17.0pp).',
      },
    ];
    const profileDiffs: ColumnProfileDiff[] = [
      {
        name: 'shipping_zip',
        status: 'type_changed',
        oldType: 'BIGINT',
        newType: 'VARCHAR',
        oldStats: null,
        newStats: null,
        nullDeltaPp: 0,
        uniqueDelta: 10,
        avgDeltaPct: null,
        changedCellCount: 0,
        isNullSpike: false,
        isNumeric: false,
      },
      {
        name: 'discount',
        status: 'matched',
        oldType: 'DOUBLE',
        newType: 'DOUBLE',
        oldStats: {
          name: 'discount',
          type: 'DOUBLE',
          min: '0',
          max: '25',
          approxUnique: 200,
          avg: 12.5,
          std: 5,
          q25: '6',
          q50: 12.5,
          q75: '19',
          count: 10000,
          nullPercentage: 2.0,
        },
        newStats: {
          name: 'discount',
          type: 'DOUBLE',
          min: '0',
          max: '25',
          approxUnique: 200,
          avg: 12.1,
          std: 5,
          q25: '6',
          q50: 12.1,
          q75: '18',
          count: 10124,
          nullPercentage: 19.0,
        },
        nullDeltaPp: 17.0,
        uniqueDelta: 0,
        avgDeltaPct: -3.2,
        changedCellCount: 64,
        isNullSpike: true,
        isNumeric: true,
      },
    ];
    const sampleRows: DiffRow[] = [
      {
        rowIndex: 1,
        status: 'modified',
        changedCols: ['discount'],
        keyValues: { order_id: 'ORD-100005' },
        oldValues: { discount: '12.50' },
        newValues: { discount: null },
      },
    ];

    const md = generateMarkdownReport({
      oldMeta,
      newMeta,
      summary,
      profileDiffs,
      alerts,
      sampleRows,
    });

    expect(md).toContain('`orders_old.csv` vs `orders_new.parquet`');
    expect(md).toContain('**+142 added**');
    expect(md).toContain('**-18 removed**');
    expect(md).toContain('**~64 modified**');
    expect(md).toContain('Data type shift');
    expect(md).toContain('NULL rate spike');
    expect(md).toContain('`BIGINT` → `VARCHAR`');
    expect(md).toContain('`discount`: 12.50 → `NULL`');
    expect(md).toContain('0 bytes uploaded');
  });
});
