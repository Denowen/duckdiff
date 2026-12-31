import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const PRODUCTION_CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

function injectProductionCsp(): Plugin {
  return {
    name: 'duckdiff-production-csp',
    transformIndexHtml(html, ctx) {
      if (ctx.server !== undefined) {
        return html;
      }
      return html.replace(
        '</head>',
        `    <meta http-equiv="Content-Security-Policy" content="${PRODUCTION_CSP}" />\n  </head>`,
      );
    },
  };
}

export default defineConfig({
  base: process.env.GITHUB_ACTIONS ? '/duckdiff/' : '/',
  plugins: [react(), tailwindcss(), injectProductionCsp()],
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@duckdb/duckdb-wasm'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
