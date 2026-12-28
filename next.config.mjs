/** @type {import('next').NextConfig} */
const isDev = process.env.NODE_ENV !== 'production';
// GitHub Pages (and any static mirror) builds with `NEXT_OUTPUT=export`. The regular
// `next build` / `next start` deployment keeps the server route that streams the installer.
const isExport = process.env.NEXT_OUTPUT === 'export';
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');

// Next.js injects inline bootstrap scripts; 'unsafe-inline' is required unless a nonce-based
// CSP is wired at the proxy. 'unsafe-eval' is only allowed for the local dev server.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self' http://127.0.0.1:4901 http://localhost:4901 http://127.0.0.1:9000 http://localhost:9000 https:",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

const nextConfig = {
  poweredByHeader: false,
  agentRules: false,
  reactStrictMode: true,
  experimental: { agentUpgrade: false },
  turbopack: { root: process.cwd() },
  ...(basePath ? { basePath } : {}),
  ...(isExport ? { output: 'export', trailingSlash: true, images: { unoptimized: true } } : {}),
  // Static exports are served by the host (GitHub Pages); response headers only exist on a Node server.
  ...(isExport
    ? {}
    : {
        async headers() {
          return [
            {
              source: '/:path*',
              headers: [
                { key: 'Content-Security-Policy', value: csp },
                { key: 'X-Content-Type-Options', value: 'nosniff' },
                { key: 'X-Frame-Options', value: 'DENY' },
                { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
                { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
              ],
            },
            {
              source: '/downloads/:path*',
              headers: [
                { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
                { key: 'X-Content-Type-Options', value: 'nosniff' },
              ],
            },
          ];
        },
      }),
};

export default nextConfig;
