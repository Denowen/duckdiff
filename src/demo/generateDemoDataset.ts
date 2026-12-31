import { getDuckDB } from '../engine/duckdbClient.ts';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const REGIONS = ['NA', 'EU', 'APAC', 'LATAM'] as const;
const STATUSES = ['COMPLETED', 'SHIPPED', 'PENDING', 'PROCESSING'] as const;
const PROMO_CHANNELS = ['organic', 'paid_search', 'email', 'affiliate', 'direct'] as const;
const ALPHA_ZIPS = ['SW1A 1AA', 'EC1A 1BB', 'M5V 3L9', 'W1D 3QU', 'H3B 2Y5', 'G1R 4P5'] as const;

interface OrderRow {
  orderId: string;
  customerId: string;
  region: string;
  status: string;
  orderTotal: number;
  discount: number | null;
  shippingZip: string;
  createdDate: string;
  legacyRef: string;
  promoChannel: string;
}

function formatDate(daysAgo: number): string {
  const base = Date.UTC(2026, 11, 30);
  const dt = new Date(base - daysAgo * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

function csvEscape(value: string | number | null): string {
  if (value === null) return '';
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function generateDemoDataset(): Promise<{
  oldFile: File;
  newFile: File;
}> {
  const rng = mulberry32(20261231);
  const BASE_COUNT = 10_000;
  const REMOVED_COUNT = 18;
  const ADDED_COUNT = 142;

  const baseRows: OrderRow[] = [];

  for (let i = 0; i < BASE_COUNT; i += 1) {
    const orderId = `ORD-${String(100001 + i).padStart(6, '0')}`;
    const customerId = `CUST-${String(1000 + Math.floor(rng() * 3500)).padStart(4, '0')}`;
    // Weighted regions so EU is ~22% (~2,200 rows) — gives us a realistic EU ETL bug for NULL spike.
    const rRoll = rng();
    const region =
      rRoll < 0.42
        ? REGIONS[0]
        : rRoll < 0.64
          ? REGIONS[1]
          : rRoll < 0.84
            ? REGIONS[2]
            : REGIONS[3];
    const status = STATUSES[Math.floor(rng() * STATUSES.length)]!;
    const orderTotal = Number((18 + rng() * 680).toFixed(2));
    // Baseline discount NULL rate ~2.0%
    const isNullDiscount = rng() < 0.02;
    const discount = isNullDiscount ? null : Number((rng() * 25).toFixed(2));
    const shippingZip = String(10001 + Math.floor(rng() * 89998));
    const createdDate = formatDate(Math.floor(rng() * 60));
    const legacyRef = `LEG-${String(10000 + (i % 90000))}`;
    const promoChannel = PROMO_CHANNELS[Math.floor(rng() * PROMO_CHANNELS.length)]!;

    baseRows.push({
      orderId,
      customerId,
      region,
      status,
      orderTotal,
      discount,
      shippingZip,
      createdDate,
      legacyRef,
      promoChannel,
    });
  }

  // Build yesterday CSV (legacy_ref included, no promo_channel, integer shipping_zip).
  const oldLines: string[] = [
    'order_id,customer_id,region,status,order_total,discount,shipping_zip,created_date,legacy_ref',
  ];
  for (const row of baseRows) {
    oldLines.push(
      [
        row.orderId,
        row.customerId,
        row.region,
        row.status,
        row.orderTotal.toFixed(2),
        row.discount === null ? '' : row.discount.toFixed(2),
        row.shippingZip,
        row.createdDate,
        row.legacyRef,
      ]
        .map(csvEscape)
        .join(','),
    );
  }
  const oldCsvText = oldLines.join('\n');
  const oldFile = new File([oldCsvText], 'orders_yesterday.csv', { type: 'text/csv' });

  // Build today rows with:
  // - 18 removed rows (indices 100..117)
  // - 142 added rows (including alphanumeric postal codes -> shipping_zip type shifts BIGINT -> VARCHAR)
  // - 48 meaningful row mutations (status / order_total / discount)
  // - 16 tiny floating-point rounding deltas (+/-0.0004) to demonstrate Numeric Tolerance
  // - EU discount NULL regression bug (~1,700 rows -> overall discount NULL rate jumps ~2% -> ~19%)
  const removedIndices = new Set<number>();
  for (let i = 100; i < 100 + REMOVED_COUNT; i += 1) {
    removedIndices.add(i);
  }

  const meaningfulModIndices = new Set<number>();
  let cursor = 200;
  while (meaningfulModIndices.size < 48) {
    if (!removedIndices.has(cursor) && baseRows[cursor]?.region !== 'EU') {
      meaningfulModIndices.add(cursor);
    }
    cursor += 17;
  }

  const floatNoiseIndices = new Set<number>();
  cursor = 305;
  while (floatNoiseIndices.size < 16) {
    if (
      !removedIndices.has(cursor) &&
      !meaningfulModIndices.has(cursor) &&
      baseRows[cursor]?.region !== 'EU'
    ) {
      floatNoiseIndices.add(cursor);
    }
    cursor += 23;
  }

  const newLines: string[] = [
    'order_id,customer_id,region,status,order_total,discount,shipping_zip,created_date,promo_channel',
  ];

  // Target ~1,700 EU rows to lose their discount (ETL bug) so overall NULL rate lands near ~19%.
  let euNulled = 0;
  const EU_NULL_BUDGET = 1700;

  for (let i = 0; i < baseRows.length; i += 1) {
    if (removedIndices.has(i)) continue;
    const src = baseRows[i]!;

    let status = src.status;
    let orderTotal = src.orderTotal;
    let discount = src.discount;

    if (meaningfulModIndices.has(i)) {
      const pick = meaningfulModIndices.size % 3;
      void pick;
      if (i % 3 === 0) {
        status = src.status === 'PENDING' ? 'SHIPPED' : src.status === 'COMPLETED' ? 'REFUNDED' : 'COMPLETED';
      } else if (i % 3 === 1) {
        orderTotal = Number((src.orderTotal + 12.5 + (i % 7) * 4.25).toFixed(2));
      } else {
        orderTotal = Number((src.orderTotal * 1.08).toFixed(2));
        status = 'UPDATED';
      }
    } else if (floatNoiseIndices.has(i)) {
      // Tiny rounding difference that disappears when tolerance = 0.001
      const delta = i % 2 === 0 ? 0.0004 : -0.0004;
      orderTotal = Number((src.orderTotal + delta).toFixed(4));
    } else if (src.region === 'EU' && src.discount !== null && euNulled < EU_NULL_BUDGET) {
      discount = null;
      euNulled += 1;
    }

    newLines.push(
      [
        src.orderId,
        src.customerId,
        src.region,
        status,
        floatNoiseIndices.has(i) ? orderTotal.toFixed(4) : orderTotal.toFixed(2),
        discount === null ? '' : discount.toFixed(2),
        src.shippingZip,
        src.createdDate,
        src.promoChannel,
      ]
        .map(csvEscape)
        .join(','),
    );
  }

  for (let j = 0; j < ADDED_COUNT; j += 1) {
    const orderId = `ORD-${String(110001 + j).padStart(6, '0')}`;
    const customerId = `CUST-${String(1000 + Math.floor(rng() * 4200)).padStart(4, '0')}`;
    const region = REGIONS[Math.floor(rng() * REGIONS.length)]!;
    const status = j % 5 === 0 ? 'PENDING' : 'COMPLETED';
    const orderTotal = Number((29 + rng() * 540).toFixed(2));
    const discount = rng() < 0.18 ? null : Number((rng() * 20).toFixed(2));
    // Alphanumeric postal codes on new international orders trigger BIGINT -> VARCHAR schema shift.
    const shippingZip =
      j < 24
        ? ALPHA_ZIPS[j % ALPHA_ZIPS.length]!
        : String(10001 + Math.floor(rng() * 89998));
    const createdDate = '2026-12-31';
    const promoChannel = PROMO_CHANNELS[Math.floor(rng() * PROMO_CHANNELS.length)]!;

    newLines.push(
      [
        orderId,
        customerId,
        region,
        status,
        orderTotal.toFixed(2),
        discount === null ? '' : discount.toFixed(2),
        shippingZip,
        createdDate,
        promoChannel,
      ]
        .map(csvEscape)
        .join(','),
    );
  }

  const newCsvText = newLines.join('\n');

  // Convert generated today CSV into a real binary Parquet file via DuckDB-Wasm.
  const { db, conn } = await getDuckDB();
  const tmpCsvPath = `demo_today_src_${Date.now()}.csv`;
  const tmpParquetPath = `demo_today_out_${Date.now()}.parquet`;

  try {
    await db.registerFileText(tmpCsvPath, newCsvText);
    await conn.query(
      `COPY (SELECT * FROM read_csv_auto('${tmpCsvPath}', types={'shipping_zip': 'VARCHAR'})) TO '${tmpParquetPath}' (FORMAT PARQUET, COMPRESSION ZSTD)`,
    );
    const parquetBuffer = await db.copyFileToBuffer(tmpParquetPath);
    const safeBytes = new Uint8Array(parquetBuffer.byteLength);
    safeBytes.set(parquetBuffer);
    const newFile = new File([safeBytes], 'orders_today.parquet', {
      type: 'application/vnd.apache.parquet',
    });
    return { oldFile, newFile };
  } finally {
    try {
      await db.dropFile(tmpCsvPath);
    } catch {
      // Ignore cleanup failure.
    }
    try {
      await db.dropFile(tmpParquetPath);
    } catch {
      // Ignore cleanup failure.
    }
  }
}
