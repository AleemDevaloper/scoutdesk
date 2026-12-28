/**
 * Builds the fully static frontend published to GitHub Pages.
 *
 * A static host cannot run the `/downloads/windows` Route Handler that streams the
 * installer from disk, so the route is temporarily moved out of `app/` for the export
 * build and put back afterwards. The exported site instead sends `/downloads/windows`
 * to the hosted installer URL (`NEXT_PUBLIC_DOWNLOAD_URL`).
 *
 * Usage:
 *   NEXT_OUTPUT=export NEXT_PUBLIC_BASE_PATH=/scoutdesk NEXT_PUBLIC_DOWNLOAD_URL=... npm run build:pages
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(webRoot, 'app');
const routeDir = path.join(appDir, 'downloads');
const stashRoot = path.join(webRoot, '.pages-build');
const stashDir = path.join(stashRoot, 'downloads');
const outDir = path.join(webRoot, 'out');

const basePath = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');
const downloadUrl = (process.env.NEXT_PUBLIC_DOWNLOAD_URL || '').trim();

let restored = false;
function restoreRoute() {
  if (restored) return;
  restored = true;
  if (fs.existsSync(stashDir)) {
    fs.rmSync(routeDir, { recursive: true, force: true });
    fs.mkdirSync(appDir, { recursive: true });
    fs.renameSync(stashDir, routeDir);
  }
  if (fs.existsSync(stashRoot)) {
    try { fs.rmSync(stashRoot, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}
process.on('exit', restoreRoute);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => { restoreRoute(); process.exit(130); });
}

function escapeHtml(value) {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function downloadPage() {
  const hasExternal = /^https?:\/\//i.test(downloadUrl);
  const target = hasExternal ? downloadUrl : `${basePath}/download/`;
  const label = hasExternal ? 'Download Scoutdesk 1.0 for Windows' : 'Open the Scoutdesk download page';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=${escapeHtml(target)}">
<title>Download Scoutdesk for Windows</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f7f9fc; color: #0d1930; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; }
  main { max-width: 440px; margin: 24px; padding: 32px; background: #fff; border: 1px solid #e2e8f2; border-radius: 20px; box-shadow: 0 12px 32px -12px rgba(13, 25, 48, .16); text-align: center; }
  h1 { margin: 0 0 8px; font-size: 1.35rem; }
  p { margin: 0 0 20px; color: #5f6f87; line-height: 1.55; }
  a { display: inline-block; padding: 12px 20px; border-radius: 12px; background: #4353e8; color: #fff; font-weight: 600; text-decoration: none; }
</style>
</head>
<body>
<main>
  <h1>Scoutdesk 1.0 for Windows</h1>
  <p>Taking you to the installer download. If nothing happens, use the button below.</p>
  <a href="${escapeHtml(target)}" rel="noopener">${label}</a>
</main>
<script>window.location.replace(${JSON.stringify(target)});</script>
</body>
</html>
`;
}

function postProcess() {
  if (!fs.existsSync(path.join(outDir, 'index.html'))) {
    throw new Error('Static export did not produce out/index.html');
  }
  // Tell GitHub Pages to serve the exported files verbatim (no Jekyll processing).
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
  // Static replacement for the server-side installer route.
  const dlDir = path.join(outDir, 'downloads', 'windows');
  fs.mkdirSync(dlDir, { recursive: true });
  fs.writeFileSync(path.join(dlDir, 'index.html'), downloadPage(), 'utf8');

  const required = ['index.html', '404.html', 'pricing/index.html', 'download/index.html', 'portal/index.html', 'superadmin/index.html', '_next'];
  const missing = required.filter((entry) => !fs.existsSync(path.join(outDir, entry)));
  if (missing.length) throw new Error(`Static export is missing expected output: ${missing.join(', ')}`);

  const files = [];
  (function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else files.push(full);
    }
  })(outDir);
  console.log(`\nStatic export ready in web/out: ${files.length} files, basePath="${basePath || '/'}", download target="${downloadUrl || '(download page)'}"`);
}

async function main() {
  fs.rmSync(stashRoot, { recursive: true, force: true });
  // Clear any previous export so stale pages from an older build never get deployed.
  fs.rmSync(outDir, { recursive: true, force: true });
  if (fs.existsSync(routeDir)) {
    fs.mkdirSync(stashRoot, { recursive: true });
    fs.renameSync(routeDir, stashDir);
  }

  const nextBin = path.join(webRoot, 'node_modules', 'next', 'dist', 'bin', 'next');
  const result = spawnSync(process.execPath, [nextBin, 'build'], {
    cwd: webRoot,
    stdio: 'inherit',
    env: { ...process.env, NEXT_OUTPUT: 'export' },
  });
  restoreRoute();
  if (result.error) throw result.error;
  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
    return;
  }
  postProcess();
}

main().catch((error) => {
  restoreRoute();
  console.error(error);
  process.exitCode = 1;
});
