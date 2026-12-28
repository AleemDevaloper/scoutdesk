import { API_BASE } from './api';

// Static fallback metadata for the installer currently present in the repository root.
// The public download page and `/downloads/windows` prefer the latest APPROVED release
// from the Laravel backend when one exists; otherwise they fall back to this build
// (honestly labelled as the bundled unsigned installer).
export const RELEASE = {
  product: 'Scoutdesk',
  version: '1.0',
  channel: 'Windows x64',
  filename: 'Scoutdesk-1.0-Setup.exe',
  sizeBytes: 263924225,
  sizeLabel: '251.7 MB',
  sha256: 'ba4a2cf462814335d6c5b40bc8daee70151cbbe8a172245e452770f85b1ef1d9',
  signed: false,
  signingLabel: 'Not yet code-signed',
  requirements: ['Windows 10 or Windows 11 (64-bit)', 'An internet connection for WhatsApp Web and AI providers', 'An active desktop session (sleep or sign-out pauses monitoring)'],
};

// Prefix for sub-path hosting (GitHub Pages project sites live under `/scoutdesk`).
export const BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');

// A static mirror has no Node process to stream the installer, so `NEXT_PUBLIC_DOWNLOAD_URL`
// can point at a hosted release asset. Self-hosted builds keep the local `/downloads/windows` route.
export const DOWNLOAD_ROUTE = process.env.NEXT_PUBLIC_DOWNLOAD_URL || `${BASE_PATH}/downloads/windows`;

export const SYSTEM_REQUIREMENTS = [
  'Windows 10 or Windows 11 (64-bit desktop edition)',
  'Local disk space for the application, your SQLite workspace and local snapshots',
  'An internet connection for licence validation, WhatsApp Web and the AI gateway',
  'An active desktop session — sleep or sign-out pauses background monitoring',
];

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${value} B`;
}

export function formatReleaseDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function splitNotes(text) {
  return String(text || '')
    .split(/\r?\n+/)
    .map((line) => line.replace(/^[\s•*-]+/, '').trim())
    .filter(Boolean);
}

/** Normalises a backend release payload into the shape the download page renders. */
export function releaseFromApi(data) {
  const version = String(data?.version || RELEASE.version);
  const signature = String(data?.signature_status || 'not_checked');
  const signed = signature === 'valid';
  const notes = splitNotes(data?.release_notes);
  return {
    source: 'api',
    id: data.id,
    product: 'Scoutdesk',
    version,
    channel: String(data.channel || 'stable'),
    platform: data.platform || 'windows-x64',
    channelLabel: data.channel === 'beta' ? 'Windows x64 · Beta' : 'Windows x64 · Stable',
    title: data.title || `Scoutdesk ${version} for Windows`,
    filename: `Scoutdesk-${version}-Setup.exe`,
    sizeBytes: Number(data.file_size) || 0,
    sizeLabel: formatBytes(data.file_size),
    sha256: String(data.sha256 || ''),
    signed,
    signingLabel: signed ? 'Publisher-signed (Authenticode)' : signature === 'invalid' ? 'Signature invalid' : 'Not code-signed',
    signatureStatus: signature,
    mandatory: Boolean(data.mandatory),
    minimumVersion: data.minimum_version || null,
    releaseDate: formatReleaseDate(data.published_at),
    publishedAt: data.published_at || null,
    releaseNotes: notes,
    downloadHref: `${API_BASE}/releases/${encodeURIComponent(data.id)}/download`,
    checksumHref: `${API_BASE}/releases/${encodeURIComponent(data.id)}/checksum`,
    requirements: SYSTEM_REQUIREMENTS,
  };
}

export function staticRelease() {
  return {
    ...RELEASE,
    source: 'static',
    platform: 'windows-x64',
    channelLabel: RELEASE.channel,
    title: `Scoutdesk ${RELEASE.version} for Windows`,
    releaseDate: '',
    publishedAt: null,
    mandatory: false,
    minimumVersion: null,
    releaseNotes: [],
    signatureStatus: 'unsigned',
    downloadHref: DOWNLOAD_ROUTE,
    checksumHref: null,
    requirements: SYSTEM_REQUIREMENTS,
  };
}

/**
 * Server-side lookup of the latest approved stable Windows release.
 * Never throws: an unreachable API simply yields the bundled static release fallback.
 */
export async function getLatestPublicRelease(channel = 'stable') {
  try {
    const response = await fetch(`${API_BASE}/releases/latest?channel=${encodeURIComponent(channel)}`, {
      headers: { Accept: 'application/json' },
      cache: process.env.NEXT_OUTPUT === 'export' ? 'force-cache' : 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return { release: staticRelease(), live: false, reason: response.status === 404 ? 'no_approved_release' : 'api_unavailable' };
    const json = await response.json();
    if (!json?.data?.id || !json?.data?.sha256) return { release: staticRelease(), live: false, reason: 'invalid_payload' };
    return { release: releaseFromApi(json.data), live: true, reason: '' };
  } catch {
    return { release: staticRelease(), live: false, reason: 'api_unavailable' };
  }
}
