'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Brand from '../Brand';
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
import TeamTab from './TeamTab';
import SettingsTab from './SettingsTab';
import MessagesTab from './MessagesTab';
import AuditTab from './AuditTab';
import ReleasesTab from './ReleasesTab';
import DevicesTab from './DevicesTab';
import SupportChatTab from './SupportChatTab';

export const CONSOLE_TABS = [
  { id: 'overview', label: 'Overview', icon: 'grid', group: 'Commercial', visible: (can) => can('customers.read') },
  { id: 'licenses', label: 'Licences', icon: 'key', group: 'Commercial', visible: (can) => can('licenses.read') || can('licenses.manage') },
  { id: 'customers', label: 'Customers', icon: 'building', group: 'Commercial', visible: (can) => can('customers.read') },
  { id: 'customer-users', label: 'Customer users', icon: 'users', group: 'Commercial', visible: (can) => can('users.manage') },
  { id: 'plans', label: 'Plans & prices', icon: 'card', group: 'Commercial', visible: (can) => can('plans.manage') },
  { id: 'trials', label: 'Trials', icon: 'sparkles', group: 'Commercial', visible: (can) => can('trials.manage') },
  { id: 'subscriptions', label: 'Subscriptions', icon: 'refresh', group: 'Commercial', visible: (can) => can('subscriptions.manage') || can('subscriptions.read') },
  { id: 'devices', label: 'Devices', icon: 'monitor', group: 'Commercial', visible: (can) => can('devices.read') || can('devices.manage') },
  { id: 'releases', label: 'Software releases', icon: 'download', group: 'Platform', visible: (can) => can('releases.manage') },
  { id: 'support', label: 'Chat support', icon: 'message', group: 'Platform', visible: (can) => can('support.manage') },
  { id: 'team', label: 'Team & roles', icon: 'shield', group: 'Governance', visible: (can) => can('admins.manage') },
  { id: 'settings', label: 'Settings', icon: 'settings', group: 'Governance', visible: (can) => can('settings.manage') },
  { id: 'messages', label: 'Messages', icon: 'mail', group: 'Governance', visible: (can) => can('settings.manage') },
  { id: 'audit', label: 'Audit logs', icon: 'fileText', group: 'Governance', visible: (can) => can('audit.read') },
];

const NAV_GROUPS = ['Commercial', 'Platform', 'Governance'];

export default function AdminConsole({ me, onSignOut }) {
  const admin = me.admin;
  const can = useCallback((permission) => (admin.permissions || []).includes('*') || (admin.permissions || []).includes(permission), [admin.permissions]);
  const visibleTabs = CONSOLE_TABS.filter((item) => item.visible(can));
  const [tab, setTab] = useState(visibleTabs[0]?.id || '');
  const [orgs, setOrgs] = useState([]);
  const [plans, setPlans] = useState([]);
  const [chatUnread, setChatUnread] = useState(0);
  const [notice, setNotice] = useState(null);
  const [sharedError, setSharedError] = useState('');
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

  useEffect(() => {
    refreshShared();
  }, [refreshShared]);

  useEffect(() => {
    if (!visibleTabs.some((item) => item.id === tab)) setTab(visibleTabs[0]?.id || '');
  }, [tab, visibleTabs]);

  // Unread support-chat badge while the administrator is working in another console tab.
  useEffect(() => {
    if (tab === 'support' || !can('support.manage')) return undefined;
    let cancelled = false;
    let timer = null;
    async function check() {
      try {
        const result = await apiRequest('/admin/support/chat');
        if (!cancelled) setChatUnread(Number(result?.data?.unread || 0));
      } catch (err) {
        if (err?.status === 401) onSignOut({ silent: true });
      }
      if (!cancelled) timer = window.setTimeout(check, 20000);
    }
    timer = window.setTimeout(check, 1500);
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [tab, can, onSignOut]);

  const activeTab = visibleTabs.find((item) => item.id === tab) || visibleTabs[0];
  const tabProps = { notify, onUnauthorized: () => onSignOut({ silent: true }), can };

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
                      {item.id === 'support' && chatUnread > 0 ? <em className="admin-nav-badge">{chatUnread}</em> : null}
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
                {item.id === 'support' && chatUnread > 0 ? <span className="admin-tab-badge">{chatUnread}</span> : null}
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

          {tab === 'overview' && activeTab ? <OverviewTab {...tabProps} setTab={setTab} /> : null}
          {tab === 'licenses' && activeTab ? <LicensesTab {...tabProps} orgs={orgs} plans={plans} refreshShared={refreshShared} /> : null}
          {tab === 'customers' && activeTab ? <CustomersTab {...tabProps} orgs={orgs} setOrgs={setOrgs} /> : null}
          {tab === 'customer-users' && activeTab ? <CustomerUsersTab {...tabProps} orgs={orgs} /> : null}
          {tab === 'plans' && activeTab ? <PlansTab {...tabProps} refreshShared={refreshShared} /> : null}
          {tab === 'trials' && activeTab ? <TrialsTab {...tabProps} orgs={orgs} plans={plans} refreshShared={refreshShared} /> : null}
          {tab === 'subscriptions' && activeTab ? <SubscriptionsTab {...tabProps} orgs={orgs} plans={plans} /> : null}
          {tab === 'devices' && activeTab ? <DevicesTab {...tabProps} orgs={orgs} /> : null}
          {tab === 'releases' && activeTab ? <ReleasesTab {...tabProps} /> : null}
          {tab === 'support' && activeTab ? <SupportChatTab {...tabProps} onUnreadChange={setChatUnread} /> : null}
          {tab === 'team' && activeTab ? <TeamTab {...tabProps} me={me} /> : null}
          {tab === 'settings' && activeTab ? <SettingsTab {...tabProps} plans={plans} /> : null}
          {tab === 'messages' && activeTab ? <MessagesTab {...tabProps} /> : null}
          {tab === 'audit' && activeTab ? <AuditTab {...tabProps} orgs={orgs} /> : null}
        </main>
      </div>
    </div>
  );
}
