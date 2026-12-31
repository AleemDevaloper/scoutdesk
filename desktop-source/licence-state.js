/**
 * Licence state shared inside the local Node worker.
 *
 * The desktop main process owns the signed lease and pushes a sanitised summary to the worker
 * through SD_LICENSE_* environment variables and later {type:"license"} IPC messages. Nothing here
 * can upgrade the subscription status: it only mirrors what the main process verified locally.
 */

const UNMANAGED = Object.freeze({
  managed: false,
  mode: "full",
  phase: "unmanaged",
  planName: null,
  status: null,
  leaseState: null,
  expiresAt: null,
  licenseExpiresAt: null,
  offlineUntil: null,
  offlineGraceHours: null,
  renewalUrl: null,
  reason: null,
  organizationId: null,
  organizationName: null,
  accountEmail: null,
  lastValidatedAt: null,
  clockRollbackDetected: false,
  features: {},
});

let current = { ...UNMANAGED };

export function applyLicenseEnv(env = process.env) {
  const mode = env.SD_LICENSE_MODE;
  if (mode !== "full" && mode !== "restricted") {
    current = { ...UNMANAGED, features: {} };
    return current;
  }
  let summary = {};
  let features = {};
  try {
    summary = JSON.parse(env.SD_LICENSE_STATUS || "{}") || {};
  } catch {
    summary = {};
  }
  try {
    features = JSON.parse(env.SD_LICENSE_FEATURES || "{}") || {};
  } catch {
    features = {};
  }
  current = {
    managed: true,
    mode: mode === "full" ? "full" : "restricted",
    phase: String(summary.phase || (mode === "full" ? "active" : "restricted")),
    planName: summary.planName ?? null,
    status: summary.status ?? null,
    leaseState: summary.leaseState ?? null,
    expiresAt: summary.expiresAt ?? null,
    licenseExpiresAt: summary.licenseExpiresAt ?? null,
    offlineUntil: summary.offlineUntil ?? null,
    offlineGraceHours: summary.offlineGraceHours ?? null,
    renewalUrl: typeof summary.renewalUrl === "string" ? summary.renewalUrl : null,
    reason: summary.reason ?? null,
    organizationId: summary.organizationId ?? null,
    organizationName: summary.organizationName ?? null,
    accountEmail: summary.accountEmail ?? null,
    lastValidatedAt: summary.lastValidatedAt ?? null,
    clockRollbackDetected: Boolean(summary.clockRollbackDetected),
    features: Object.fromEntries(
      Object.entries(features).map(([name, value]) => [name, value === true]),
    ),
  };
  return current;
}

export function currentLicense() {
  return current;
}

/** True when the desktop main process reports that the signed lease is expired, revoked or tampered. */
export function isRestricted() {
  return current.managed && current.mode !== "full";
}

/** Unmanaged (legacy local-only) workspaces keep their original behaviour; managed workspaces follow entitlements. */
export function featureEnabled(name) {
  if (!current.managed) return true;
  return current.features[name] === true;
}

export function licenseView() {
  return { ...current, readOnly: isRestricted() };
}
