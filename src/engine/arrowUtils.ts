export function normalizeArrowValue(
  value: unknown,
): string | number | boolean | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    if (Number.isNaN(value)) return null;
    return value;
  }
  if (typeof value === 'bigint') {
    if (value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER)) {
      return Number(value);
    }
    return value.toString();
  }
  if (typeof value === 'string') {
    return value;
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return value.toISOString();
  }
  if (ArrayBuffer.isView(value)) {
    // DuckDB-Wasm / Arrow decimal values are often Uint32Array views or objects with toString().
    if (typeof (value as { toString?: () => string }).toString === 'function') {
      const str = value.toString();
      if (str && str !== '[object Uint32Array]' && str !== '[object Int32Array]') {
        return str;
      }
    }
    return Array.from(value as Uint8Array).join(',');
  }
  if (typeof value === 'object') {
    const asObj = value as { toJSON?: () => unknown; toString?: () => string };
    if (typeof asObj.toString === 'function') {
      const str = asObj.toString();
      if (str && str !== '[object Object]') {
        return str;
      }
    }
    try {
      return JSON.stringify(value, (_, v) =>
        typeof v === 'bigint' ? v.toString() : v,
      );
    } catch {
      return String(value);
    }
  }
  return String(value);
}

export function formatCellValue(value: unknown): string | null {
  const normalized = normalizeArrowValue(value);
  if (normalized === null) {
    return null;
  }
  if (typeof normalized === 'boolean') {
    return normalized ? 'true' : 'false';
  }
  if (typeof normalized === 'number') {
    return String(normalized);
  }
  return normalized;
}

export function parseNullPercentage(raw: unknown): number {
  const normalized = normalizeArrowValue(raw);
  if (normalized === null || typeof normalized === 'boolean') {
    return 0;
  }
  let num: number;
  if (typeof normalized === 'number') {
    num = normalized;
  } else {
    const cleaned = normalized.trim().replace(/%$/, '').replace(/,/g, '');
    if (!cleaned) return 0;
    num = Number.parseFloat(cleaned);
  }
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, num));
}

export function parseOptionalNumber(raw: unknown): number | null {
  const normalized = normalizeArrowValue(raw);
  if (normalized === null || typeof normalized === 'boolean') {
    return null;
  }
  if (typeof normalized === 'number') {
    return Number.isFinite(normalized) ? normalized : null;
  }
  const cleaned = normalized.trim().replace(/,/g, '');
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

const NUMERIC_TYPE_RE =
  /^(TINYINT|SMALLINT|INTEGER|INT\d*|BIGINT|HUGEINT|UTINYINT|USMALLINT|UINTEGER|UINT\d*|UBIGINT|UHUGEINT|FLOAT\d*|DOUBLE|REAL|DECIMAL(\s*\(.*\))?|NUMERIC(\s*\(.*\))?)$/i;

export function isNumericDuckDBType(typeStr: string | null | undefined): boolean {
  if (!typeStr) return false;
  return NUMERIC_TYPE_RE.test(typeStr.trim());
}

export function formatCompactNumber(value: number | null, maxDecimals = 2): string {
  if (value === null || !Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  if (Number.isInteger(value)) return new Intl.NumberFormat('en-US').format(value);
  return value.toFixed(maxDecimals).replace(/\.?0+$/, '');
}
