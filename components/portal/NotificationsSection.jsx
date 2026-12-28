'use client';

import { useRouter } from 'next/navigation';
import { Icon } from '../icons';
import { EmptyState, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { formatDate, relativeTime, SectionError, SectionHeader, titleCase, usePortalResource } from './shared';

const TYPE_TONE = { refund_completed: 'green', refund_rejected: 'red', support_received: 'indigo', support_updated: 'amber', system_notice: 'indigo', payment_succeeded: 'green', payment_failed: 'red' };

export default function NotificationsSection({ orgId, onUnauthorized, flash, onUnreadChange, setTab }) {
  const router = useRouter();
  const notificationsRes = usePortalResource(() => apiRequest('/portal/notifications', { organizationId: orgId }), [orgId], onUnauthorized);
  const items = notificationsRes.data?.data || [];
  const unread = Number(notificationsRes.data?.unread || 0);

  async function syncUnread(result) {
    if (result && typeof result.unread === 'number') onUnreadChange(result.unread);
    else {
      const fresh = await notificationsRes.reload(true);
      if (fresh && typeof fresh.unread === 'number') onUnreadChange(fresh.unread);
    }
  }

  async function markRead(item) {
    if (item.read) return;
    try {
      await apiRequest(`/portal/notifications/${item.id}/read`, { method: 'POST', organizationId: orgId, body: {} });
      notificationsRes.setData((current) => current ? { ...current, data: current.data.map((row) => row.id === item.id ? { ...row, read: true } : row), unread: Math.max(0, Number(current.unread || 0) - 1) } : current);
      const next = Math.max(0, unread - 1);
      onUnreadChange(next);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      flash('danger', err.message || 'Could not mark the notification as read.');
    }
  }

  async function markAllRead() {
    try {
      const result = await apiRequest('/portal/notifications/read-all', { method: 'POST', organizationId: orgId, body: {} });
      notificationsRes.setData((current) => current ? { ...current, data: current.data.map((row) => ({ ...row, read: true })), unread: 0 } : current);
      onUnreadChange(0);
      flash('success', `${result.updated ?? 0} notification${result.updated === 1 ? '' : 's'} marked as read.`);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      flash('danger', err.message || 'Could not mark notifications as read.');
    }
  }

  function openAction(item) {
    if (!item.action_url) return;
    if (!item.read) markRead(item);
    if (item.action_url.startsWith('/portal')) {
      const tab = new URLSearchParams(item.action_url.split('?')[1] || '').get('tab');
      if (tab) setTab(tab);
    } else if (item.action_url.startsWith('/')) {
      router.push(item.action_url);
    }
  }

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Notifications"
        title="Account and subscription notices."
        subtitle="Payment confirmations, refund updates, support replies and service announcements for your organisation. Notifications are shown in-product; no customer CRM content is ever included."
        onRefresh={async () => { const fresh = await notificationsRes.reload(); await syncUnread(fresh); }}
        busy={notificationsRes.loading}
      >
        <Pill tone={unread ? 'amber' : 'green'}>{unread} unread</Pill>
        <button type="button" className="btn btn-secondary btn-sm" onClick={markAllRead} disabled={unread === 0}><Icon name="check" size={15} /> Mark all read</button>
      </SectionHeader>

      <SectionError message={notificationsRes.error} onRetry={() => notificationsRes.reload()} />

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="inbox" size={18} /> Inbox</h2><Pill tone="indigo">{items.length} shown</Pill></div>
        {notificationsRes.loading && items.length === 0 ? <p className="muted">Loading notifications…</p> : items.length === 0 ? (
          <EmptyState icon="inbox" title="No notifications yet">Notices about your subscription, invoices, refunds and support requests will appear here.</EmptyState>
        ) : (
          <ul className="portal-notification-list">
            {items.map((item) => (
              <li key={item.id} className={item.read ? '' : 'is-unread'}>
                <span className={`portal-notif-dot ${TYPE_TONE[item.type] ? `tone-${TYPE_TONE[item.type]}` : ''}`} aria-hidden="true" />
                <div className="portal-notif-body">
                  <div className="portal-notif-head">
                    <b>{item.title}</b>
                    <span className="pill pill-neutral">{titleCase(String(item.type || 'notice').replace(/_/g, ' '))}</span>
                    {!item.read ? <span className="pill pill-indigo">New</span> : null}
                  </div>
                  <p>{item.body}</p>
                  <small>{item.created_at ? `${formatDate(item.created_at, { time: true })} · ${relativeTime(item.created_at)}` : ''}</small>
                </div>
                <div className="portal-notif-actions">
                  {item.action_url ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => openAction(item)}>Open <Icon name="arrow" size={14} /></button> : null}
                  {!item.read ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => markRead(item)}><Icon name="check" size={14} /> Mark read</button> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
