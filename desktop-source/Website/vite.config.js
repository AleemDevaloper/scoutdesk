import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleDownload } from './lib/download-handler.js';

const source = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'src');

const headers = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' ws://127.0.0.1:3000 ws://localhost:3000 http://127.0.0.1:4901 http://localhost:4901 http://127.0.0.1:9000 http://localhost:9000 https:; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

async function sendDownload(req, res) {
  try {
    const response = await handleDownload(new Request(`http://${req.headers.host || '127.0.0.1:3000'}${req.url}`, { method: req.method, headers: req.headers }));
    res.statusCode = response.status;
    for (const [name, value] of response.headers) res.setHeader(name, value);
    if (!response.body || req.method === 'HEAD') return res.end();
    const { Readable } = await import('node:stream');
    Readable.fromWeb(response.body).pipe(res);
  } catch {
    res.statusCode = 500;
    res.end('Download service unavailable.');
  }
}

export default defineConfig({
  plugins: [react(), {
    name: 'scoutdesk-download-route',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/downloads/windows') return next();
        for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
        void sendDownload(req, res);
      });
      server.middlewares.use((_req, res, next) => {
        for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
        next();
      });
    },
  }],
  resolve: {
    alias: [
      { find: '@', replacement: source },
    ],
  },
  server: { port: 3000, strictPort: true },
  preview: { port: 3000, strictPort: true },
});
