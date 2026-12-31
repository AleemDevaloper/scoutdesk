'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from '@/Link.jsx';
import Brand from '../Brand';
import NotificationBell from '../NotificationBell';
import { Icon } from '../icons';
import { Notice, Pill } from '../ui';
import { apiRequest, rowsOf } from '../../lib/api';
import { formatDate, initials, relativeTime } from '../../lib/format';
import OverviewTab from './OverviewTab';
import LicensesTab from './LicensesTab';
import CustomersTab from './CustomersTab';
import CustomerUsersTab from './CustomerUsersTab';
import PlansTab from './PlansTab';
import TrialsTab from './TrialsTab';
import SubscriptionsTab from './SubscriptionsTab';
import ProvidersTab from './ProvidersTab';
import TeamTab from './TeamTab';
import SettingsTab from './SettingsTab';
import MessagesTab from './MessagesTab';
import AuditTab from './AuditTab';
import ReleasesTab from './ReleasesTab';
import DevicesTab from './DevicesTab';
import PaymentsTab from './PaymentsTab';
import UsageTab from './UsageTab';
import SupportTab from './SupportTab';

export const CONSOLE_TABS = [
  { id: 'overview', label: 'Overview', icon: 'grid', group: 'Commercial', visible: (can) => can('customers.read') },
  { id: 'licenses', label: 'Licences', icon: 'key', group: 'Commercial', visible: (can) => can('licenses.read') || can('licenses.manage') },
  { id: 'customers', label: 'Customers', icon: 'building', group: 'Commercial', visible: (can) => can('customers.read') },
  { id: 'customer-users', label: 'Customer users', icon: 'users', group: 'Commercial', visible: (can) => can('*') },
  { id: 'plans', label: 'Plans & prices', icon: 'card', group: 'Commercial', visible: (can) => can('plans.manage') },
  { id: 'trials', label: 'Trials', icon: 'sparkles', group: 'Commercial', visible: (can) => can('trials.manage') },
  { id: 'subscriptions', label: 'Subscriptions', icon: 'refresh', group: 'Commercial', visible: (can) => can('subscriptions.manage') || can('subscriptions.read') },
  { id: 'payments', label: 'Payments & invoices', icon: 'card', group: 'Commercial', visible: (can) => can('payments.read') || can('payments.manage') || can('refunds.manage') || can('invoices.manage') },
  { id: 'devices', label: 'Devices', icon: 'monitor', group: 'Commercial', visible: (can) => can('devices.read') || can('devices.manage') },
  { id: 'providers', label: 'API vault & routing', icon: 'lock', group: 'AI & software', visible: (can) => can('providers.manage') },
  { id: 'usage', label: 'AI usage', icon: 'barChart', group: 'AI & software', visible: (can) => can('usage.read') },
  { id: 'releases', label: 'Software releases', icon: 'download', group: 'AI & software', visible: (can) => can('releases.manage') },
  { id: 'support', label: 'Support & notices', icon: 'lifeBuoy', group: 'AI & software', visible: (can) => can('support.manage') },
  { id: 'team', label: 'Team & roles', icon: 'shield', group: 'Governance', visible: (can) => can('admins.manage') },
  { id: 'settings', label: 'Settings', icon: 'settings', group: 'Governance', visible: (can) => can('settings.manage') },
  { id: 'messages', label: 'Messages', icon: 'mail', group: 'Governance', visible: (can) => can('settings.manage') },
  { id: 'audit', label: 'Audit logs', icon: 'fileText', group: 'Governance', visible: (can) => can('audit.read') },
];

const NAV_GROUPS = ['Commercial', 'AI & software', 'Governance'];

export default function AdminConsole({ me, onSignOut }) {
  const admin = me.admin;
  const can = useCallback((permission) => (admin.permissions || []).includes('*') || (admin.permissions || []).includes(permission), [admin.permissions]);
  const visibleTabs = CONSOLE_TABS.filter((item) => item.visible(can));
  const [tab, setTab] = useState(visibleTabs[0]?.id || '');
  const [visitedTabs, setVisitedTabs] = useState(() => new Set([visibleTabs[0]?.id || '']));
  const [orgs, setOrgs] = useState([]);
  const [plans, setPlans] = useState([]);
  const [notice, setNotice] = useState(null);
  const [sharedError, setSharedError] = useState('');
  const [adminNotifs, setAdminNotifs] = useState([]);
  const [adminUnread, setAdminUnread] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);
  const noticeTimer = useRef(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; window.clearTimeout(noticeTimer.current); };
  }, []);

  const notify = useCallback((tone, message) => {
    if (!mounted.current) return;
    setNotice({ tone, message });
    window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => { if (mounted.current) setNotice(null); }, 7000);
  }, []);

  const refreshShared = useCallback(async () => {
    if (!mounted.current) return;
    setSharedError('');
    const tasks = [apiRequest('/plans', { auth: false })];
    if (can('customers.read')) tasks.push(apiRequest('/admin/organizations'));
    const [plansRes, orgsRes] = await Promise.allSettled(tasks);
    if (!mounted.current) return;
    if (plansRes.status === 'fulfilled') setPlans(rowsOf(plansRes.value));
    else if (orgsRes?.status === 'rejected' && orgsRes.reason?.status === 401) { onSignOut({ silent: true }); return; }
    if (orgsRes) {
      if (orgsRes.status === 'fulfilled') setOrgs(rowsOf(orgsRes.value));
      else if (orgsRes.reason?.status === 401) { onSignOut({ silent: true }); return; }
      else if (orgsRes.reason?.status === 403) setSharedError('Your role can view the console but cannot list customer organisations.');
    }
    if (plansRes.status === 'rejected' && plansRes.reason?.status === 401) onSignOut({ silent: true });
  }, [can, onSignOut]);

  const onUnauthorized = useCallback(() => {
    onSignOut({ silent: true });
  }, [onSignOut]);

  const loadAdminNotifications = useCallback(async (quiet = false) => {
    if (!mounted.current) return;
    if (!quiet) setNotifLoading(true);
    try {
      const result = await apiRequest('/admin/notifications');
      if (!mounted.current) return;
      setAdminNotifs(Array.isArray(result?.data) ? result.data : []);
      setAdminUnread(Number(result?.unread || 0));
    } catch (err) {
      if (err?.status === 401) onUnauthorized();
    } finally {
      if (mounted.current) setNotifLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    refreshShared();
    loadAdminNotifications();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadAdminNotifications(true);
    }, 60000);
    return () => window.clearInterval(timer);
  }, [refreshShared, loadAdminNotifications]);

  async function handleSelectAdminNotif(item) {
    if (!item.read) {
      setAdminNotifs((prev) => prev.map((row) => (row.id === item.id ? { ...row, read: true } : row)));
      setAdminUnread((prev) => Math.max(0, prev - 1));
      apiRequest('/admin/notifications/read', { method: 'POST', body: { key: item.id } }).catch(() => {});
    }
    if (item.tab && visibleTabs.some((entry) => entry.id === item.tab)) setTab(item.tab);
  }

  async function handleMarkAllAdminRead() {
    const keys = adminNotifs.filter((item) => !item.read).map((item) => item.id);
    if (keys.length === 0) return;
    setAdminNotifs((prev) => prev.map((row) => ({ ...row, read: true })));
    setAdminUnread(0);
    try {
      await apiRequest('/admin/notifications/read-all', { method: 'POST', body: { keys } });
    } catch (err) {
      if (err?.status === 401) onUnauthorized();
    }
  }

  useEffect(() => {
    if (!visibleTabs.some((item) => item.id === tab)) {
      const fallback = visibleTabs[0]?.id || '';
      setTab(fallback);
      if (fallback) setVisitedTabs((prev) => (prev.has(fallback) ? prev : new Set(prev).add(fallback)));
      return;
    }
    if (tab) setVisitedTabs((prev) => (prev.has(tab) ? prev : new Set(prev).add(tab)));
  }, [tab, visibleTabs]);

  const activeTab = visibleTabs.find((item) => item.id === tab) || visibleTabs[0];
  const tabProps = { notify, onUnauthorized, can };
  const isMounted = (id) => Boolean(activeTab && (tab === id || visitedTabs.has(id)));

  return (
    <div className="admin-root">
      <header className="admin-header">
        <div className="admin-header-inner">
          <div className="admin-header-left">
            <Brand light href="/" />
            <span className="admin-header-divider" />
            <span className="admin-surface">Super Admin</span>
          </div>
          <div className="admin-header-right">
            <Link href="/" className="admin-head-link"><Icon name="external" size={15} /> View website</Link>
            <NotificationBell
              dark
              items={adminNotifs}
              unread={adminUnread}
              loading={notifLoading}
              onOpen={() => loadAdminNotifications(true)}
              onSelectItem={handleSelectAdminNotif}
              onMarkAllRead={handleMarkAllAdminRead}
            />
            <div className="admin-user">
              <span className="admin-avatar">{initials(me.user.name)}</span>
              <div><b>{me.user.name}</b><small>{admin.role_name}{admin.last_login_at ? ` · last sign-in ${relativeTime(admin.last_login_at)}` : ''}</small></div>
            </div>
            <button type="button" className="btn btn-admin-ghost btn-sm" onClick={() => onSignOut()}><Icon name="logout" size={15} /> Sign out</button>
          </div>
        </div>
      </header>

      <div className="admin-shell">
        <aside className="admin-side">
          <div className="admin-role-card">
            <span className="eyebrow">Signed in as</span>
            <b>{admin.role_name}</b>
            <span className="admin-role-email">{me.user.email}</span>
            <Pill tone="indigo">{admin.permissions?.includes('*') ? 'Full authority' : `${admin.permissions?.length || 0} authorities`}</Pill>
          </div>
          <nav className="admin-nav" aria-label="Super Admin sections">
            {NAV_GROUPS.map((group) => {
              const items = visibleTabs.filter((item) => item.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} className="admin-nav-group">
                  <span className="admin-nav-label">{group}</span>
                  {items.map((item) => (
                    <button key={item.id} type="button" className={`admin-nav-item ${tab === item.id ? 'is-active' : ''}`} onClick={() => setTab(item.id)} aria-current={tab === item.id ? 'page' : undefined}>
                      <Icon name={item.icon} size={17} /><span>{item.label}</span>
                    </button>
                  ))}
                </div>
              );
            })}
          </nav>
          <div className="admin-side-note">
            <Icon name="shield" size={17} />
            <p>One-time licence keys are shown once and stored only as hashes. Sensitive actions are written to the audit log with a reason.</p>
          </div>
        </aside>

        <main className="admin-main" id="main-content">
          <div className="admin-mobile-tabs" role="tablist" aria-label="Console sections">
            {visibleTabs.map((item) => (
              <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'is-active' : ''} onClick={() => setTab(item.id)}>
                <Icon name={item.icon} size={15} /> {item.label}
              </button>
            ))}
          </div>
          <div className="admin-mobile-user">
            <b>{admin.role_name}</b> · {me.user.email}
            <button type="button" className="link-btn" onClick={() => onSignOut()}>Sign out</button>
          </div>

          {notice ? <Notice tone={notice.tone}>{notice.message}</Notice> : null}
          {sharedError && tab !== 'customers' ? <Notice tone="warn">{sharedError}</Notice> : null}

          {!activeTab ? (
            <div className="admin-empty-access">
              <span className="icon-tile amber"><Icon name="lock" size={26} /></span>
              <h2>No console authorities assigned</h2>
              <p>Your administrator account does not currently have any permissions. Ask a Super Admin to update your role.</p>
            </div>
          ) : null}

          {isMounted('overview') ? <div hidden={tab !== 'overview'}><OverviewTab {...tabProps} setTab={setTab} /></div> : null}
          {isMounted('licenses') ? <div hidden={tab !== 'licenses'}><LicensesTab {...tabProps} orgs={orgs} plans={plans} refreshShared={refreshShared} /></div> : null}
          {isMounted('customers') ? <div hidden={tab !== 'customers'}><CustomersTab {...tabProps} orgs={orgs} setOrgs={setOrgs} isSuperAdmin={admin.role === 'super_admin'} /></div> : null}
          {isMounted('customer-users') ? <div hidden={tab !== 'customer-users'}><CustomerUsersTab {...tabProps} orgs={orgs} /></div> : null}
          {isMounted('plans') ? <div hidden={tab !== 'plans'}><PlansTab {...tabProps} refreshShared={refreshShared} /></div> : null}
          {isMounted('trials') ? <div hidden={tab !== 'trials'}><TrialsTab {...tabProps} orgs={orgs} plans={plans} refreshShared={refreshShared} /></div> : null}
          {isMounted('subscriptions') ? <div hidden={tab !== 'subscriptions'}><SubscriptionsTab {...tabProps} orgs={orgs} plans={plans} /></div> : null}
          {isMounted('providers') ? <div hidden={tab !== 'providers'}><ProvidersTab {...tabProps} orgs={orgs} /></div> : null}
          {isMounted('payments') ? <div hidden={tab !== 'payments'}><PaymentsTab {...tabProps} orgs={orgs} /></div> : null}
          {isMounted('devices') ? <div hidden={tab !== 'devices'}><DevicesTab {...tabProps} orgs={orgs} /></div> : null}
          {isMounted('usage') ? <div hidden={tab !== 'usage'}><UsageTab {...tabProps} /></div> : null}
          {isMounted('releases') ? <div hidden={tab !== 'releases'}><ReleasesTab {...tabProps} /></div> : null}
          {isMounted('support') ? <div hidden={tab !== 'support'}><SupportTab {...tabProps} orgs={orgs} /></div> : null}
          {isMounted('team') ? <div hidden={tab !== 'team'}><TeamTab {...tabProps} me={me} /></div> : null}
          {isMounted('settings') ? <div hidden={tab !== 'settings'}><SettingsTab {...tabProps} plans={plans} /></div> : null}
          {isMounted('messages') ? <div hidden={tab !== 'messages'}><MessagesTab {...tabProps} /></div> : null}
          {isMounted('audit') ? <div hidden={tab !== 'audit'}><AuditTab {...tabProps} orgs={orgs} /></div> : null}
        </main>
      </div>
    </div>
  );
}
