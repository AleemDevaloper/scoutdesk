'use client';

import { Icon } from '../icons';

export function errorsFrom(err) {
  const result = {};
  const errors = err?.payload?.errors;
  if (errors && typeof errors === 'object') {
    for (const [key, value] of Object.entries(errors)) result[key] = Array.isArray(value) ? value[0] : String(value);
  }
  return result;
}

export function statusTone(status) {
  if (['active', 'verified', 'succeeded', 'replied', 'ok', 'enabled', 'healthy', 'approved', 'completed', 'resolved', 'paid', 'trialing'].includes(status)) return 'green';
  if (['pending', 'issued', 'past_due', 'grace_period', 'read', 'draft', 'partially_refunded', 'unpaid', 'open', 'in_review', 'in_progress', 'degraded', 'rolled_back'].includes(status)) return 'amber';
  if (['suspended', 'revoked', 'expired', 'cancelled', 'disabled', 'failed', 'unavailable', 'rejected', 'refunded', 'void', 'closed', 'deactivated', 'overdue'].includes(status)) return 'red';
  if (['archived'].includes(status)) return 'neutral';
  return 'neutral';
}

export function TabHeader({ eyebrow, title, subtitle, children }) {
  return (
    <div className="admin-tab-head">
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      {children ? <div className="admin-tab-actions">{children}</div> : null}
    </div>
  );
}

export function Pagination({ page, lastPage, total, onPage, busy = false }) {
  if (!lastPage || lastPage <= 1) return total !== undefined ? <p className="admin-count">{total} record{Number(total) === 1 ? '' : 's'}</p> : null;
  return (
    <div className="admin-pagination">
      <span className="admin-count">{total} records · page {page} of {lastPage}</span>
      <div>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy || page <= 1} onClick={() => onPage(page - 1)}><Icon name="chevronLeft" size={15} /> Previous</button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={busy || page >= lastPage} onClick={() => onPage(page + 1)}>Next <Icon name="chevronRight" size={15} /></button>
      </div>
    </div>
  );
}

export const PERMISSION_LABELS = {
  '*': 'All authorities (wildcard)',
  'customers.read': 'View customers, organisations and overview',
  'customers.manage': 'Suspend and reactivate customer organisations',
  'licenses.read': 'View licences',
  'licenses.manage': 'Issue and edit licences, limits and offline grace',
  'devices.read': 'View registered devices',
  'devices.manage': 'Manage devices',
  'plans.manage': 'Create and edit plans, prices and entitlements',
  'trials.manage': 'Grant, extend and suspend guided demos',
  'subscriptions.manage': 'Create subscriptions and record transitions and payments',
  'providers.manage': 'Manage API providers, encrypted credentials and assignments',
  'admins.manage': 'View roles and change administrator authorities',
  'users.manage': 'Create, edit, suspend and delete customer portal users',
  'settings.manage': 'Edit global commercial settings and triage contact messages',
  'audit.read': 'Read the audit log',
  'payments.read': 'View payments',
  'payments.manage': 'Confirm manual payments and reconcile pending payments',
  'refunds.manage': 'Request, complete and reject payment refunds',
  'invoices.manage': 'Manage invoices',
  'subscriptions.read': 'View customer subscriptions',
  'usage.read': 'View usage records and reports',
  'releases.manage': 'Manage desktop releases',
  'system.read': 'View system information',
  'support.manage': 'Manage support requests',
};

export function permissionLabel(code) {
  return PERMISSION_LABELS[code] || code;
}

export function metadataSummary(metadata) {
  if (!metadata || typeof metadata !== 'object') return '';
  return Object.entries(metadata)
    .filter(([, value]) => value !== null && value !== undefined && typeof value !== 'object')
    .slice(0, 3)
    .map(([key, value]) => `${key.replace(/_/g, ' ')}: ${String(value).slice(0, 42)}`)
    .join(' · ');
}

export function MetadataCell({ metadata }) {
  if (!metadata || (typeof metadata === 'object' && Object.keys(metadata).length === 0)) return <span className="muted">—</span>;
  const summary = metadataSummary(metadata);
  return (
    <details className="meta-details">
      <summary>{summary || 'View details'}</summary>
      <pre>{JSON.stringify(metadata, null, 2)}</pre>
    </details>
  );
}

export function FormError({ children }) {
  if (!children) return null;
  return <span className="field-error">{children}</span>;
}

export function toLocalInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function isoFromLocal(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function intOrNull(value) {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : null;
}

export function orgLabel(org) {
  return org ? org.name : 'Unknown organisation';
}

export function planOptionLabel(plan) {
  return plan.code === 'trial' ? `${plan.name} (demo plan)` : plan.name;
}
