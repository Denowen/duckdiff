# duckdiff

**Local-first CSV, TSV, Parquet & JSONL diff + schema profiler powered by DuckDB-Wasm.**  
Compare two datasets directly in your browser with **zero uploads**, **zero backend**, and a strict production Content Security Policy (`connect-src 'self' blob:`).

[![CI](https://github.com/Denowen/duckdiff/actions/workflows/ci.yml/badge.svg)](https://github.com/Denowen/duckdiff/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)](./LICENSE)
[![Engine: DuckDB-Wasm](https://img.shields.io/badge/Engine-DuckDB--Wasm-fbbf24.svg)](https://duckdb.org/docs/api/wasm/overview.html)
[![Privacy: 0 Bytes Uploaded](https://img.shields.io/badge/Privacy-0%20bytes%20uploaded-10b981.svg)](#privacy--security)

**Live Demo:** [https://denowen.github.io/duckdiff/](https://denowen.github.io/duckdiff/)  
Click **Try 10K-Row Demo** on load to generate and compare a real cross-format `orders_yesterday.csv` vs `orders_today.parquet` snapshot in ~1 second.

## Screenshots

### Schema & Profile Drift Detection
![duckdiff Schema and Profile view showing data type shift, removed column, NULL rate spike, and distribution metrics](./docs/screenshots/schema-profile.png)

### Row & Cell-Level Diff Grid (with Numeric Tolerance)
![duckdiff Row and Cell Diff virtualized grid highlighting changed cells and numeric tolerance](./docs/screenshots/row-diff.png)

---

## Why duckdiff?

After an ETL run, dbt model change, or API migration, engineers usually ask the same question: *"What actually changed between yesterday's file and today's?"*

| Feature | **duckdiff** | Online CSV Diff Sites | General SQL Shells | CLI Tools (`daff`/`csvdiff`) |
| :--- | :---: | :---: | :---: | :---: |
| **100% Local (Zero Uploads)** | ✅ | ❌ Uploads data | ⚠️ Often CDN-backed | ✅ |
| **Parquet & JSONL Support** | ✅ | ❌ Usually CSV only | ✅ | ⚠️ Limited |
| **Cross-Format Diff (`csv` vs `parquet`)** | ✅ | ❌ | Manual SQL | ❌ |
| **Schema Drift & NULL Spike Profiler** | ✅ | ❌ | Manual SQL | ❌ |
| **Cell-Level `old → new` Virtual Grid** | ✅ | ⚠️ Slow >10 MB | ❌ Raw tables | Terminal only |
| **Numeric Tolerance (`±0.001`)** | ✅ | ❌ | Manual SQL | ⚠️ Varies |
| **PR-Ready Markdown Export** | ✅ | ❌ | ❌ | ❌ |
| **Zero Install Required** | ✅ | ✅ | ✅ | ❌ |

---

## Key Features

- **Cross-Format Engine:** Drag and drop any combination of `.csv`, `.tsv`, `.parquet` (`.pq`), `.jsonl` (`.ndjson`), or `.json` — including `old.csv` directly against `new.parquet`.
- **Automatic Primary, Composite & Positional Keys:** Ranks shared columns by exact uniqueness and non-null ratios, supports **composite keys** (`NULL`-safe joins with deterministic duplicate-key tie-breaking), and includes a **Row Index (`#`) positional mode** for keyless files.
- **Schema & Distribution Profiler:** Flags added/removed columns, data type shifts (e.g. `BIGINT → VARCHAR`), NULL rate spikes (`≥ 5pp`), approximate cardinality deltas, and numeric `min / p50 / avg / max` shifts.
- **High-Speed Virtualized Diff Grid:** Filter by status (`Added`, `Removed`, `Modified`, `Unchanged`), jump directly to rows where a specific column changed, toggle changed-columns-only view, or write a custom SQL `WHERE` clause (e.g. `order_total > 250 AND region = 'EU'`).
- **Numeric Tolerance Threshold:** Ignore floating-point rounding noise with one click (`Exact`, `0.001`, `0.01`, `0.1`, or custom tolerance).
- **Side-by-Side Row Inspector:** Click any row to open a vertical comparison drawer showing every field (`old → new`).
- **Exports Built for Workflows:** Download the filtered diff as **CSV**, **ZSTD-compressed Parquet**, or copy/download a **GitHub PR-ready Markdown report**.
- **Large File Guard:** Files larger than 150 MB automatically surface a **Sample Mode (first 100,000 rows)** option to stay within browser WASM memory limits.

---

## Architecture

All computation stays inside the user's browser tab via a sandboxed Web Worker. WASM binaries and worker scripts are bundled locally with Vite (`?url` imports) — no external CDN requests are made.

```mermaid
flowchart LR
    A["Local Files\n(CSV / TSV / Parquet / JSONL)"] -->|"Zero-copy\nBROWSER_FILEREADER"| B["DuckDB-Wasm\n(Web Worker)"]
    B -->|"DESCRIBE + SUMMARIZE"| C["Schema & Profile\nDrift Analyzer"]
    B -->|"FULL OUTER JOIN +\nIS DISTINCT FROM +\nTolerance"| D["Diff Views & Table\n(diff_all / diff_changes)"]
    C --> E["React UI\n(Schema Profile Tab)"]
    D --> F["Virtualized Grid\n(@tanstack/react-virtual)"]
    D --> G["Local Exports\n(CSV / Parquet ZSTD / PR .md)"]
```

---

## Quick Start

```bash
git clone https://github.com/Denowen/duckdiff.git
cd duckdiff
pnpm install
pnpm dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Start local Vite dev server |
| `pnpm typecheck` | Run TypeScript strict type checking (`tsc --noEmit`) |
| `pnpm test` | Run Vitest unit test suite |
| `pnpm build` | Build production static bundle with strict CSP meta tag |
| `pnpm preview` | Preview the production build locally |

---

## Privacy & Security

- **Zero Backend, Zero Telemetry:** There are no API servers, analytics scripts, or upload endpoints.
- **Self-Bundled WASM:** DuckDB-Wasm `.wasm` and `.worker.js` files are emitted into `dist/assets/` at build time rather than fetched from jsDelivr or another CDN.
- **Strict Production CSP:** `vite.config.ts` injects the following Content Security Policy into production builds:
  ```text
  default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self';
  ```

---

## Roadmap

- [x] **v0.1.0:** Local-first CSV/TSV/Parquet/JSONL cross-format diff, schema & NULL profiler, primary / composite / positional (`#`) keys, numeric tolerance, custom SQL `WHERE` filter, CSV / ZSTD Parquet / PR Markdown export, 10K-row demo generator.
- [ ] **v0.5:** Saved diff profiles & presets, Excel (`.xlsx`) import support, multi-column distribution histograms.
- [ ] **v1.0:** Installable offline PWA + `npx duckdiff old.parquet new.parquet --key id` CLI & GitHub Action for CI golden-dataset regression checks.

---

## Contributing

Contributions are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Security Policy](./SECURITY.md) before opening a pull request or reporting an issue.

## License

[MIT](./LICENSE) © 2026 Denowen
