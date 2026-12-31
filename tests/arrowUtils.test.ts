import { describe, expect, it } from 'vitest';
import {
  formatCellValue,
  isNumericDuckDBType,
  normalizeArrowValue,
  parseNullPercentage,
  parseOptionalNumber,
} from '../src/engine/arrowUtils.ts';

describe('arrowUtils', () => {
  it('normalizes Arrow scalar types safely', () => {
    expect(normalizeArrowValue(null)).toBeNull();
    expect(normalizeArrowValue(undefined)).toBeNull();
    expect(normalizeArrowValue(Number.NaN)).toBeNull();
    expect(normalizeArrowValue(true)).toBe(true);
    expect(normalizeArrowValue(42)).toBe(42);
    expect(normalizeArrowValue(BigInt(12345))).toBe(12345);
    expect(normalizeArrowValue(BigInt('9007199254740993123'))).toBe('9007199254740993123');
    expect(normalizeArrowValue(new Date('2026-12-31T00:00:00.000Z'))).toBe(
      '2026-12-31T00:00:00.000Z',
    );
  });

  it('distinguishes SQL NULL from empty string and zero', () => {
    expect(formatCellValue(null)).toBeNull();
    expect(formatCellValue(undefined)).toBeNull();
    expect(formatCellValue('')).toBe('');
    expect(formatCellValue(0)).toBe('0');
    expect(formatCellValue(false)).toBe('false');
    expect(formatCellValue('hello')).toBe('hello');
  });

  it('parses DuckDB SUMMARIZE null_percentage variants defensively', () => {
    expect(parseNullPercentage(19)).toBe(19);
    expect(parseNullPercentage('19.25')).toBe(19.25);
    expect(parseNullPercentage('19.25%')).toBe(19.25);
    expect(parseNullPercentage('120%')).toBe(100);
    expect(parseNullPercentage('-5')).toBe(0);
    expect(parseNullPercentage(null)).toBe(0);
    expect(parseNullPercentage('')).toBe(0);
  });

  it('parses optional numeric strings', () => {
    expect(parseOptionalNumber('1,234.5')).toBe(1234.5);
    expect(parseOptionalNumber(null)).toBeNull();
    expect(parseOptionalNumber('not-a-number')).toBeNull();
  });

  it('detects DuckDB numeric column types accurately', () => {
    expect(isNumericDuckDBType('BIGINT')).toBe(true);
    expect(isNumericDuckDBType('DOUBLE')).toBe(true);
    expect(isNumericDuckDBType('DECIMAL(18, 4)')).toBe(true);
    expect(isNumericDuckDBType('HUGEINT')).toBe(true);
    expect(isNumericDuckDBType('FLOAT')).toBe(true);
    expect(isNumericDuckDBType('VARCHAR')).toBe(false);
    expect(isNumericDuckDBType('DATE')).toBe(false);
    expect(isNumericDuckDBType('BOOLEAN')).toBe(false);
    expect(isNumericDuckDBType(null)).toBe(false);
  });
});
