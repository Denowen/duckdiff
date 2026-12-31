# Security Policy

## Architecture & Data Privacy

**duckdiff** is a 100% client-side, local-first static web application:

- No files, rows, column names, or statistics are ever uploaded to a server.
- All DuckDB-Wasm binaries and worker scripts are self-bundled into `dist/assets/` (no external CDNs).
- Production builds inject a strict Content Security Policy:
  ```text
  default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'self';
  ```

## Supported Versions

| Version | Supported |
| :--- | :---: |
| `0.1.x` | ✅ |

## Reporting a Vulnerability

If you discover a security vulnerability (for example, a CSP bypass, unexpected network egress, XSS via crafted CSV/Parquet cell values, or SQL escaping bug):

1. Please **do not** open a public issue with exploit details.
2. Open a private advisory via GitHub **Security → Report a vulnerability** on [Denowen/duckdiff](https://github.com/Denowen/duckdiff/security).
3. Include a minimal reproduction using **synthetic/anonymized data only**.

We aim to acknowledge reports within 72 hours and issue a patch promptly once confirmed.
