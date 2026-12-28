'use client';

import { useState } from 'react';
import { Icon } from '../icons';
import { EmptyState, Field, Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { errorsFrom, formatDate, initials, relativeTime, SectionError, SectionHeader, statusTone, titleCase, usePortalResource } from './shared';

export default function TeamSection({ orgId, orgData, canManage, onUnauthorized, flash, refreshOrg }) {
  const teamRes = usePortalResource(() => apiRequest(`/organizations/${orgId}/team`, { organizationId: orgId }), [orgId], onUnauthorized);
  const team = teamRes.data ? { members: teamRes.data.members || [], invitations: teamRes.data.invitations || [] } : { members: [], invitations: [] };
  const limits = orgData?.plan?.limits || {};
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'member' });
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteFieldErrors, setInviteFieldErrors] = useState({});

  async function sendInvite(event) {
    event.preventDefault();
    setInviteError('');
    const errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteForm.email.trim())) errors.email = 'Enter a valid email address.';
    setInviteFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setInviteBusy(true);
    try {
      const email = inviteForm.email.trim();
      const result = await apiRequest(`/organizations/${orgId}/invitations`, { method: 'POST', organizationId: orgId, body: { email, role: inviteForm.role } });
      setInviteForm({ email: '', role: 'member' });
      flash('success', `Invitation sent to ${result.invitation?.email || email}. It expires in seven days.`);
      await teamRes.reload(true);
      await refreshOrg(true);
    } catch (err) {
      if (err?.status === 401) { onUnauthorized(); return; }
      setInviteError(err.message || 'Could not send the invitation.');
      setInviteFieldErrors(errorsFrom(err));
    } finally {
      setInviteBusy(false);
    }
  }

  const seatLimit = Number(limits.users ?? 0);
  const usedSeats = team.members.length + team.invitations.length;
  const atLimit = seatLimit > 0 && usedSeats >= seatLimit;

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Team members"
        title={`People in ${orgData?.organization?.name || 'your organisation'}.`}
        subtitle="Your organisation membership controls access to this portal and your commercial account. Local desktop workspace users are managed separately inside Scoutdesk."
        onRefresh={() => teamRes.reload()}
        busy={teamRes.loading}
      />

      <SectionError message={teamRes.error} onRetry={() => teamRes.reload()} />

      {seatLimit ? (
        <Notice tone={atLimit ? 'warn' : 'info'}>
          <b>{team.members.length}</b> active member{team.members.length === 1 ? '' : 's'} and <b>{team.invitations.length}</b> pending invitation{team.invitations.length === 1 ? '' : 's'} on a plan with <b>{seatLimit}</b> seat{seatLimit === 1 ? '' : 's'}.{atLimit ? ' Upgrade your plan or wait for an invitation to expire before inviting more people.' : ''}
        </Notice>
      ) : null}

      <div className="team-grid">
        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="users" size={18} /> Members</h2><Pill tone="indigo">{team.members.length} active</Pill></div>
          {teamRes.loading && team.members.length === 0 ? <p className="muted">Loading team…</p> : team.members.length === 0 ? <EmptyState icon="users" title="No members loaded">Refresh to load the team for this organisation.</EmptyState> : (
            <ul className="member-list">
              {team.members.map((member) => (
                <li key={member.id}>
                  <span className="member-avatar">{initials(member.user?.name)}</span>
                  <div><b>{member.user?.name || 'Member'}{member.user?.email === undefined ? '' : ''}</b><small>{member.user?.email}</small></div>
                  <Pill tone={member.role === 'owner' ? 'indigo' : member.role === 'admin' ? 'green' : 'neutral'}>{titleCase(member.role)}</Pill>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="mail" size={18} /> Pending invitations</h2><Pill tone={team.invitations.length ? 'amber' : 'neutral'}>{team.invitations.length}</Pill></div>
          {team.invitations.length === 0 ? <EmptyState icon="mail" title="No pending invitations">Invitations you send appear here until they are accepted or expire after seven days.</EmptyState> : (
            <ul className="invite-list">
              {team.invitations.map((invite) => (
                <li key={invite.id}>
                  <span className="member-avatar soft">{initials(invite.email)}</span>
                  <div><b>{invite.email}</b><small>Role: {titleCase(invite.role)} · expires {formatDate(invite.expires_at)} · sent {relativeTime(invite.created_at)}</small></div>
                  <Pill tone="amber">Pending</Pill>
                </li>
              ))}
            </ul>
          )}
          <div className="invite-form-wrap">
            <h3>Invite a colleague</h3>
            {canManage ? (
              <form onSubmit={sendInvite} noValidate>
                {inviteError ? <Notice tone="danger">{inviteError}</Notice> : null}
                <div className="invite-form-row">
                  <div style={{ flex: 1 }}>
                    <Field label="Email address" required>
                      <input type="email" value={inviteForm.email} onChange={(event) => { setInviteForm((current) => ({ ...current, email: event.target.value })); setInviteFieldErrors({}); }} placeholder="colleague@company.com" aria-invalid={Boolean(inviteFieldErrors.email)} />
                    </Field>
                    {inviteFieldErrors.email ? <span className="field-error">{inviteFieldErrors.email}</span> : null}
                  </div>
                  <Field label="Role" required>
                    <select value={inviteForm.role} onChange={(event) => setInviteForm((current) => ({ ...current, role: event.target.value }))}>
                      <option value="member">Member</option>
                      <option value="admin">Admin</option>
                    </select>
                  </Field>
                </div>
                <p className="fine">Admins can invite people, manage devices, request demos and manage billing. Members have read access. Invitations must be accepted by the invited email address and count against your plan&apos;s user allowance while pending.</p>
                <button type="submit" className="btn btn-primary" disabled={inviteBusy || atLimit}>{inviteBusy ? 'Sending invitation…' : 'Send invitation'} {inviteBusy ? null : <Icon name="send" size={16} />}</button>
                {atLimit ? <p className="fine">Seat allowance reached — upgrade the plan to invite more people.</p> : null}
              </form>
            ) : (
              <Notice tone="info">Only organisation owners and admins can invite team members.</Notice>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
