# Contributing to duckdiff

Thank you for your interest in improving **duckdiff**!

## Development Setup

Requirements:
- Node.js 20+
- pnpm 9+

```bash
pnpm install
pnpm dev
```

## Before Submitting a Pull Request

Make sure all checks pass locally:

```bash
pnpm typecheck
pnpm test
pnpm build
```

## Guidelines

1. **Preserve zero-upload privacy:** Never add external CDN fetches, telemetry, analytics, or remote API calls. All DuckDB-Wasm assets must remain self-bundled.
2. **Keep pure SQL/Arrow logic testable:** Place SQL builders and Arrow/formatting helpers in `src/engine/` or `src/utils/` without DOM coupling and add unit tests in `tests/`.
3. **Keep diffs focused:** Submit small, reviewable pull requests with a clear description of the problem and solution.
4. **Be mathematically honest:** Never fabricate metrics or silently coerce `NULL` into strings or zeros.

## Reporting Bugs

Open a GitHub issue with:
- Browser name and version
- File format(s) and approximate row/column count (do **not** attach private data!)
- Steps to reproduce and any console error message
