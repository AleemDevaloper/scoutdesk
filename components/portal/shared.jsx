'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { Notice } from '../ui';
import { compactNumber, daysLeft, formatDate, initials, money, relativeTime, titleCase } from '../../lib/format';

export function errorsFrom(err) {
  const result = {};
  const errors = err?.payload?.errors;
  if (errors && typeof errors === 'object') {
    for (const [key, value] of Object.entries(errors)) result[key] = Array.isArray(value) ? value[0] : String(value);
  }
  return result;
}

export function statusTone(status) {
  if (['active', 'trialing', 'verified', 'joined', 'succeeded', 'approved', 'healthy', 'paid', 'completed', 'resolved', 'enabled', 'ok', 'upcoming'].includes(status)) return 'green';
  if (['pending', 'issued', 'past_due', 'grace_period', 'open', 'draft', 'degraded', 'partially_refunded', 'unpaid', 'rolled_back', 'in_review', 'in_progress'].includes(status)) return 'amber';
  if (['suspended', 'revoked', 'expired', 'cancelled', 'failed', 'unavailable', 'closed', 'overdue', 'refunded', 'void', 'disabled', 'rejected'].includes(status)) return 'red';
  return 'neutral';
}

export function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${value} B`;
}

export function formatInterval(interval) {
  return interval === 'year' ? 'Annual' : interval === 'month' ? 'Monthly' : titleCase(interval || '—');
}

export function priceOf(plan, interval) {
  return (plan?.prices || []).find((price) => price.interval === interval && price.active !== false) || null;
}

export function activePrices(plan) {
  return (plan?.prices || []).filter((price) => price.active !== false);
}

export function shortTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/**
 * Loads one portal section resource. Calls `onUnauthorized` on 401 so the portal can sign the user out.
 * `deps` behaves like a useEffect dependency list; changing them reloads the resource.
 */
export function usePortalResource(loader, deps, onUnauthorized) {
  const [state, setState] = useState({ data: null, loading: true, error: '' });
  const loaderRef = useRef(loader);
  const authRef = useRef(onUnauthorized);
  const seq = useRef(0);
  const mounted = useRef(true);
  loaderRef.current = loader;
  authRef.current = onUnauthorized;

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const reload = useCallback(async (quiet = false) => {
    const id = ++seq.current;
    if (!quiet) setState((current) => ({ ...current, loading: true, error: '' }));
    try {
      const data = await loaderRef.current();
      if (mounted.current && id === seq.current) setState({ data, loading: false, error: '' });
      return data;
    } catch (err) {
      if (err?.status === 401) { authRef.current?.(); return null; }
      if (mounted.current && id === seq.current) {
        setState((current) => ({ ...current, loading: false, error: err?.message || 'This section could not be loaded right now.' }));
      }
      return null;
    }
  }, []);

  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { ...state, reload, setData: (updater) => setState((current) => ({ ...current, data: typeof updater === 'function' ? updater(current.data) : updater })) };
}

export function SectionHeader({ eyebrow, title, subtitle, onRefresh, busy, children }) {
  return (
    <div className="dash-panel-head">
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1>{title}</h1>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
      <div className="dash-panel-actions">
        {children}
        {onRefresh ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => onRefresh()} disabled={busy}>
            <Icon name="refresh" size={15} /> {busy ? 'Refreshing…' : 'Refresh'}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function SectionError({ message, onRetry }) {
  if (!message) return null;
  return (
    <Notice tone="danger">
      {message} {onRetry ? <button type="button" className="link-btn" onClick={() => onRetry()}>Try again</button> : null}
    </Notice>
  );
}

export function Meter({ percent, tone = 'indigo', label }) {
  const width = Math.min(100, Math.max(0, Number(percent) || 0));
  return (
    <div className={`portal-meter tone-${tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={width} aria-label={label || 'Usage'}>
      <span style={{ width: `${width}%` }} />
    </div>
  );
}

export function MiniBars({ items, valueKey = 'tokens', labelKey = 'date', height = 72 }) {
  const max = Math.max(1, ...items.map((item) => Number(item[valueKey]) || 0));
  return (
    <div className="portal-bars" style={{ height }} role="img" aria-label="Usage over time">
      {items.map((item) => {
        const value = Number(item[valueKey]) || 0;
        const pct = Math.max(value > 0 ? 4 : 0, Math.round((value / max) * 100));
        return (
          <span key={item[labelKey]} className={`portal-bar ${value > 0 ? 'has-value' : ''}`} style={{ height: `${pct}%` }} title={`${item[labelKey]}: ${compactNumber(value)}`} />
        );
      })}
    </div>
  );
}

export { compactNumber, daysLeft, formatDate, initials, money, relativeTime, titleCase };
