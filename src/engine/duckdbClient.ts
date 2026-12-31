import * as duckdb from '@duckdb/duckdb-wasm';
import duckdb_wasm_mvp from '@duckdb/duckdb-wasm/dist/duckdb-mvp.wasm?url';
import duckdb_worker_mvp from '@duckdb/duckdb-wasm/dist/duckdb-browser-mvp.worker.js?url';
import duckdb_wasm_eh from '@duckdb/duckdb-wasm/dist/duckdb-eh.wasm?url';
import duckdb_worker_eh from '@duckdb/duckdb-wasm/dist/duckdb-browser-eh.worker.js?url';

export interface DuckDBHandle {
  db: duckdb.AsyncDuckDB;
  conn: duckdb.AsyncDuckDBConnection;
  version: string;
}

const LOCAL_BUNDLES: duckdb.DuckDBBundles = {
  mvp: {
    mainModule: duckdb_wasm_mvp,
    mainWorker: duckdb_worker_mvp,
  },
  eh: {
    mainModule: duckdb_wasm_eh,
    mainWorker: duckdb_worker_eh,
  },
};

let initPromise: Promise<DuckDBHandle> | null = null;

async function initializeDuckDB(): Promise<DuckDBHandle> {
  const bundle = await duckdb.selectBundle(LOCAL_BUNDLES);
  if (!bundle.mainWorker) {
    throw new Error('Could not resolve local DuckDB-Wasm worker bundle.');
  }

  const worker = new Worker(bundle.mainWorker);
  const logger = new duckdb.ConsoleLogger(duckdb.LogLevel.WARNING);
  const db = new duckdb.AsyncDuckDB(logger, worker);
  await db.instantiate(bundle.mainModule, bundle.pthreadWorker);

  const conn = await db.connect();

  let version = 'Wasm';
  try {
    const res = await conn.query('SELECT version() AS v');
    const first = res.toArray()[0]?.toJSON() as { v?: unknown } | undefined;
    if (first?.v) {
      version = String(first.v);
    }
  } catch {
    // Keep fallback label if version query fails.
  }

  return { db, conn, version };
}

export function getDuckDB(): Promise<DuckDBHandle> {
  if (!initPromise) {
    initPromise = initializeDuckDB().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
