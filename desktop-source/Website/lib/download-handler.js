import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { API_BASE } from './api.js';
import { RELEASE } from './release.js';

async function latestApprovedRelease() {
  try {
    const response = await fetch(`${API_BASE}/releases/latest?channel=stable`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return null;
    const id = (await response.json())?.data?.id;
    return id ? `${API_BASE}/releases/${encodeURIComponent(id)}/download` : null;
  } catch {
    return null;
  }
}

function approvedRedirect(target) {
  return new Response(null, {
    status: 307,
    headers: { Location: target, 'Cache-Control': 'no-store', 'X-Scoutdesk-Release-Source': 'backend' },
  });
}

function installerPath() {
  const base = process.env.SCOUT_INSTALLER_DIR
    ? path.resolve(process.env.SCOUT_INSTALLER_DIR)
    : path.resolve(process.cwd(), '..');
  return path.join(base, path.basename(RELEASE.filename));
}

async function statInstaller() {
  const file = installerPath();
  try {
    const info = await fs.stat(file);
    if (!info.isFile()) return { file, error: 'not_a_file' };
    if (info.size !== RELEASE.sizeBytes) return { file, error: 'size_mismatch', size: info.size };
    return { file, size: info.size };
  } catch {
    return { file, error: 'missing' };
  }
}

function baseHeaders(size) {
  return {
    'Content-Type': 'application/vnd.microsoft.portable-executable',
    'Content-Disposition': `attachment; filename="${RELEASE.filename}"`,
    'Content-Length': String(size),
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'X-Scoutdesk-Sha256': RELEASE.sha256,
    'Cache-Control': 'public, max-age=0, must-revalidate',
  };
}

function unavailable(reason) {
  return new Response(JSON.stringify({
    error: { code: 'installer_unavailable', message: 'The Windows installer is not available from this server right now. Please try again shortly or contact support.' },
    reason,
  }), { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

export async function handleDownload(request) {
  const approved = await latestApprovedRelease();
  if (approved) return approvedRedirect(approved);
  const info = await statInstaller();
  if (info.error) return request.method === 'HEAD'
    ? new Response(null, { status: info.error === 'missing' ? 404 : 503, headers: { 'Cache-Control': 'no-store' } })
    : unavailable(info.error);
  if (request.method === 'HEAD') return new Response(null, { status: 200, headers: baseHeaders(info.size) });

  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      let start;
      let end;
      if (match[1] === '' && match[2] !== '') {
        const suffix = Number(match[2]);
        if (Number.isSafeInteger(suffix) && suffix > 0) {
          start = Math.max(0, info.size - suffix);
          end = info.size - 1;
        }
      } else {
        start = Number(match[1]);
        end = match[2] === '' ? info.size - 1 : Math.min(Number(match[2]), info.size - 1);
      }
      if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start < info.size && end >= start) {
        const stream = Readable.toWeb(createReadStream(info.file, { start, end }));
        return new Response(stream, {
          status: 206,
          headers: { ...baseHeaders(info.size), 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${info.size}` },
        });
      }
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } });
    }
  }
  return new Response(Readable.toWeb(createReadStream(info.file)), { status: 200, headers: baseHeaders(info.size) });
}
