'use client';

import { Icon } from '../icons';
import { EmptyState, Notice, Pill } from '../ui';
import { apiRequest } from '../../lib/api';
import { initials, titleCase } from '../../lib/format';
import { SectionError, SectionHeader, statusTone, usePortalResource } from './shared';

export default function TeamSection({ orgId, orgData, onUnauthorized }) {
  const teamRes = usePortalResource(() => apiRequest(`/organizations/${orgId}/team`, { organizationId: orgId }), [orgId], onUnauthorized);
  const members = teamRes.data?.members || [];

  return (
    <section className="dash-panel">
      <SectionHeader
        eyebrow="Team members"
        title={`People in ${orgData?.organization?.name || 'your organisation'}.`}
        subtitle="Team access is provisioned by Scoutdesk Super Admin. Contact support to add a user, change an account or reset a password."
        onRefresh={() => teamRes.reload()}
        busy={teamRes.loading}
      />
      <SectionError message={teamRes.error} onRetry={() => teamRes.reload()} />
      <Notice tone="info"><Icon name="shield" size={18} /> Only a Scoutdesk Super Admin can create or edit portal users and passwords.</Notice>
      <div className="team-grid">
        <div className="dash-card">
          <div className="dash-card-head"><h2><Icon name="users" size={18} /> Members</h2><Pill tone="indigo">{members.length} active</Pill></div>
          {teamRes.loading && members.length === 0 ? <p className="muted">Loading team…</p> : members.length === 0 ? <EmptyState icon="users" title="No members loaded">Refresh to load the team for this organisation.</EmptyState> : (
            <ul className="member-list">
              {members.map((member) => (
                <li key={member.id}>
                  <span className="member-avatar">{initials(member.user?.name)}</span>
                  <div><b>{member.user?.name || 'Member'}</b><small>{member.user?.email}</small></div>
                  <Pill tone={member.role === 'owner' ? 'indigo' : member.role === 'admin' ? 'green' : 'neutral'}>{titleCase(member.role)}</Pill>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
