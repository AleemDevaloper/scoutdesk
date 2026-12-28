import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { API_BASE } from '../../../lib/api';
import { RELEASE } from '../../../lib/release';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// When a Super Admin has approved a release on the stable channel, the public download
// points at that privately stored installer through the backend's public latest-release
// endpoint. Otherwise the bundled repository-root installer remains the fallback.
async function latestApprovedRelease() {
  try {
    const response = await fetch(`${API_BASE}/releases/latest?channel=stable`, {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (!response.ok) return null;
    const json = await response.json();
    const id = json?.data?.id;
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

// The binary lives in the repository/product root (one level above web/) or in a mounted
// directory supplied at runtime. Keeping it out of public/ avoids shipping a 251 MB copy and
// makes the release folder the single source of truth.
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

function unavailable(reason) {
  return new Response(
    JSON.stringify({
      error: {
        code: 'installer_unavailable',
        message: 'The Windows installer is not available from this server right now. Please try again shortly or contact support.',
      },
      reason,
    }),
    { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } },
  );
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

export async function HEAD() {
  const approved = await latestApprovedRelease();
  if (approved) return approvedRedirect(approved);
  const info = await statInstaller();
  if (info.error) return new Response(null, { status: info.error === 'missing' ? 404 : 503, headers: { 'Cache-Control': 'no-store' } });
  return new Response(null, { status: 200, headers: baseHeaders(info.size) });
}

export async function GET(request) {
  const approved = await latestApprovedRelease();
  if (approved) return approvedRedirect(approved);
  const info = await statInstaller();
  if (info.error) return unavailable(info.error);

  const range = request.headers.get('range');
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (match) {
      let start;
      let end;
      if (match[1] === '' && match[2] !== '') {
        // Suffix range: last N bytes.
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
        const length = end - start + 1;
        const stream = Readable.toWeb(createReadStream(info.file, { start, end }));
        return new Response(stream, {
          status: 206,
          headers: {
            ...baseHeaders(info.size),
            'Content-Length': String(length),
            'Content-Range': `bytes ${start}-${end}/${info.size}`,
          },
        });
      }
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } });
    }
  }

  const stream = Readable.toWeb(createReadStream(info.file));
  return new Response(stream, { status: 200, headers: baseHeaders(info.size) });
}
