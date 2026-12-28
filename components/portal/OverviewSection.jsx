'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Icon } from '../icons';
import { Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { compactNumber, daysLeft, formatInterval, formatDate, statusTone, titleCase } from './shared';

const QUICK_LINKS = [
  { id: 'devices', label: 'Devices', icon: 'monitor', text: 'See activated PCs and deactivate lost or replaced devices.' },
  { id: 'downloads', label: 'Downloads', icon: 'download', text: 'Get the latest approved Windows installer and verify its checksum.' },
  { id: 'api', label: 'AI assignment', icon: 'sparkles', text: 'Review the AI provider, models and monthly allowance assigned to you.' },
  { id: 'billing', label: 'Billing', icon: 'card', text: 'Renew, switch plans or complete a pending transfer.' },
  { id: 'invoices', label: 'Invoices', icon: 'fileText', text: 'Download-ready invoice history with payment references.' },
  { id: 'support', label: 'Support', icon: 'lifeBuoy', text: 'Open a ticket and read replies from the Scoutdesk team.' },
];

export default function OverviewSection({ orgData, canManage, refreshOrg, setTab, me, flash, onUnauthorized, showKey }) {
  const [trialBusy, setTrialBusy] = useState(false);
  const org = orgData.organization;
  const plan = orgData.plan;
  const subscription = orgData.subscription;
  const trial = orgData.trial;
  const licenses = orgData.licenses || [];
  const counts = orgData.counts || {};
  const limits = plan?.limits || {};
  const activeLicenses = licenses.filter((license) => ['active', 'trialing'].includes(license.status));
  const activeTrial = trial && trial.status === 'active' && trial.ends_at && new Date(trial.ends_at).getTime() > Date.now() ? trial : null;
  const deviceLimit = Number(limits.devices ?? activeLicenses[0]?.max_devices ?? 0);
  const seatsUsed = Number(counts.members ?? 0) + Number(counts.pending_invitations ?? 0);

  async function requestTrial() {
    setTrialBusy(true);
    try {
      const result = await apiRequest('/trials/request', { method: 'POST', organizationId: org.id, body: { organization_id: org.id } });
      showKey(result.license_key, `Your ${result.trial?.trial_days || ''}-day guided demo is active for ${org.name}. Save this one-time licence key and use it to activate the desktop app.`);
      flash('success', 'Guided demo started. Save the one-time licence key shown.');
      await refreshOrg();
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      flash('danger', err.message || 'Could not start the guided demo.');
    } finally {
      setTrialBusy(false);
    }
  }

  return (
    <section className="dash-panel">
      <div className="dash-welcome">
        <div>
          <span className="eyebrow">Dashboard</span>
          <h1>Welcome back, {me.user.name.split(' ')[0]}.</h1>
          <p>Here is where {org.name} stands today. Your leads, chats and reports stay on your own Windows devices.</p>
        </div>
        <div className="dash-welcome-actions">
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => refreshOrg()}><Icon name="refresh" size={15} /> Refresh</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('subscription')}><Icon name="card" size={15} /> Manage subscription</button>
        </div>
      </div>

      <div className="dash-stats">
        <div className="dash-stat">
          <span className="dash-stat-icon indigo"><Icon name="card" size={20} /></span>
          <small>Current plan</small>
          <b>{plan?.name || 'No plan yet'}</b>
          <span>{subscription ? `${titleCase(subscription.status)} · ${formatInterval(subscription.billing_interval)}` : activeTrial ? `Guided demo · ends ${formatDate(activeTrial.ends_at)}` : 'Start a demo or subscribe'}</span>
        </div>
        <div className="dash-stat">
          <span className="dash-stat-icon aqua"><Icon name="key" size={20} /></span>
          <small>Licences</small>
          <b>{licenses.length}</b>
          <span>{activeLicenses.length} active or trialing</span>
        </div>
        <div className="dash-stat">
          <span className="dash-stat-icon violet"><Icon name="monitor" size={20} /></span>
          <small>Devices</small>
          <b>{counts.devices ?? 0}{deviceLimit ? ` / ${deviceLimit}` : ''}</b>
          <span>{counts.devices_total ?? 0} registered in total</span>
        </div>
        <div className="dash-stat">
          <span className="dash-stat-icon teal"><Icon name="users" size={20} /></span>
          <small>Team seats</small>
          <b>{counts.members ?? 0}{limits.users ? ` / ${limits.users}` : ''}</b>
          <span>{counts.pending_invitations ?? 0} pending invitation{counts.pending_invitations === 1 ? '' : 's'}</span>
        </div>
      </div>

      <div className="dash-two-col">
        <div className="dash-card">
          <div className="dash-card-head">
            <h2><Icon name="sparkles" size={18} /> Guided demo</h2>
            <Pill tone={activeTrial ? 'green' : trial ? 'neutral' : 'indigo'}>{activeTrial ? 'Active' : trial ? titleCase(trial.status) : 'Not started'}</Pill>
          </div>
          {activeTrial ? (
            <>
              <p className="dash-lead">Your guided demo is active until <b>{formatDate(activeTrial.ends_at, { time: true })}</b>. {daysLeft(activeTrial.ends_at)} day{daysLeft(activeTrial.ends_at) === 1 ? '' : 's'} remaining.</p>
              <ul className="tick-list">
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Demo length and limits are set centrally by Scoutdesk.</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Activate the desktop app with your one-time licence key.</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Your local data is never deleted when a demo ends.</span></li>
              </ul>
              <div className="dash-card-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('subscription')}>Choose a paid plan <Icon name="arrow" size={15} /></button>
                <Link href="/contact?topic=sales" className="btn btn-secondary btn-sm">Ask about an extension</Link>
              </div>
            </>
          ) : trial ? (
            <>
              <p className="dash-lead">Your organisation has already used its guided demo ({titleCase(trial.status)}). Each organisation is eligible for one demo. Pick a paid plan to keep using Scoutdesk — your local workspace data stays untouched.</p>
              <div className="dash-card-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('subscription')}>See paid plans <Icon name="arrow" size={15} /></button>
                <Link href="/contact?topic=sales" className="btn btn-secondary btn-sm">Talk to sales</Link>
              </div>
            </>
          ) : (
            <>
              <p className="dash-lead">Try the workspace with a time-boxed guided demo for <b>{org.name}</b>. Requesting a demo issues a one-time licence key for desktop activation.</p>
              <ul className="tick-list">
                <li><span className="tick"><Icon name="check" size={12} /></span><span>One demo per organisation · no card required</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Demo length and usage limits set by Scoutdesk</span></li>
                <li><span className="tick"><Icon name="check" size={12} /></span><span>Only an owner or admin can request it</span></li>
              </ul>
              {canManage ? (
                <button type="button" className="btn btn-primary" onClick={requestTrial} disabled={trialBusy}>{trialBusy ? 'Starting your demo…' : 'Request guided demo'} {trialBusy ? null : <Icon name="arrow" size={16} />}</button>
              ) : (
                <Notice tone="info">Ask an organisation owner or admin to request the demo for your team.</Notice>
              )}
            </>
          )}
        </div>

        <div className="dash-card">
          <div className="dash-card-head">
            <h2><Icon name="card" size={18} /> Subscription</h2>
            <Pill tone={subscription ? statusTone(subscription.status) : 'neutral'}>{subscription ? titleCase(subscription.status) : 'None yet'}</Pill>
          </div>
          {subscription ? (
            <>
              <dl className="dash-dl">
                <div><dt>Plan</dt><dd>{subscription.plan_name || plan?.name || '—'}</dd></div>
                <div><dt>Billing</dt><dd>{formatInterval(subscription.billing_interval)} · {formatMinor(subscription.amount_minor, subscription.currency)}</dd></div>
                <div><dt>Current period ends</dt><dd>{subscription.period_ends_at ? formatDate(subscription.period_ends_at) : '—'}</dd></div>
                <div><dt>Renewal</dt><dd>{['cancelled', 'expired'].includes(subscription.status) ? 'Will not renew' : 'Renews on the end date unless cancelled'}</dd></div>
              </dl>
              {subscription.grace_ends_at ? <Notice tone="warn">Your subscription is in its grace period until {formatDate(subscription.grace_ends_at, { time: true })}.</Notice> : null}
              <div className="dash-card-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('billing')}>Renew or change plan</button>
                {canManage ? <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTab('invoices')}>View invoices</button> : null}
              </div>
            </>
          ) : (
            <>
              <p className="dash-lead">You don&apos;t have a paid subscription yet. Compare monthly and annual plans, or request a guided demo first.</p>
              <div className="dash-card-actions">
                <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab('subscription')}>Compare plans <Icon name="arrow" size={15} /></button>
                <Link href="/contact?topic=sales" className="btn btn-secondary btn-sm">Talk to sales</Link>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="dash-card">
        <div className="dash-card-head">
          <h2><Icon name="layers" size={18} /> Your plan at a glance</h2>
          {plan ? <Pill tone="indigo">{plan.name}</Pill> : <Pill tone="neutral">No plan assigned</Pill>}
        </div>
        {plan ? (
          <div className="portal-limit-grid">
            <div><span className="icon-tile soft"><Icon name="users" size={18} /></span><b>{limits.users ?? '—'} team seats</b><small>{seatsUsed} assigned or invited</small></div>
            <div><span className="icon-tile soft"><Icon name="monitor" size={18} /></span><b>{limits.devices ?? '—'} devices</b><small>{counts.devices ?? 0} currently active</small></div>
            <div><span className="icon-tile soft"><Icon name="sparkles" size={18} /></span><b>{compactNumber(limits.ai_monthly_tokens)} AI tokens</b><small>per calendar month</small></div>
            <div><span className="icon-tile soft"><Icon name="send" size={18} /></span><b>{compactNumber(limits.campaigns)} campaigns</b><small>active at the same time</small></div>
            <div><span className="icon-tile soft"><Icon name="shield" size={18} /></span><b>{titleCase(orgData.support_level || plan.support_level || 'standard')} support</b><small>included with your plan</small></div>
          </div>
        ) : (
          <p className="dash-lead">No plan is attached to {org.name} yet. Request a guided demo or start a subscription to unlock desktop activation.</p>
        )}
      </div>

      <div className="dash-card">
        <div className="dash-card-head"><h2><Icon name="grid" size={18} /> Quick links</h2></div>
        <div className="portal-quick-grid">
          {QUICK_LINKS.map((item) => (
            <button key={item.id} type="button" className="portal-quick" onClick={() => setTab(item.id)}>
              <span className="icon-tile soft"><Icon name={item.icon} size={18} /></span>
              <span><b>{item.label}</b><small>{item.text}</small></span>
              <Icon name="chevronRight" size={16} />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function formatMinor(amountMinor, currency) {
  const value = Number(amountMinor) || 0;
  return `${(value / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency || ''}`.trim();
}
