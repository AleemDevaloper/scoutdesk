import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import CtaBand from '../../../components/CtaBand';
import { Icon } from '../../../components/icons';
import { FEATURE_DEEP_DIVES } from '../../../lib/content';

export const metadata = {
  title: 'Features — Research, WhatsApp inbox, grounded AI and guardrailed campaigns',
  description: 'Explore every surface of the Scoutdesk 1.0 Windows workspace: lead research, an always-on WhatsApp inbox, business-grounded AI, guardrailed campaigns, team access and local backups.',
};

function FeatureVisual({ id }) {
  if (id === 'research') {
    return (
      <div className="fv-card fv-pipeline">
        <div className="fv-head"><b>Pipeline board</b><span className="pill pill-indigo">24 leads</span></div>
        <div className="fv-columns">
          {[
            ['New', ['Harbour Heating', 'Allish Cosmetics']],
            ['Qualified', ['Cosmetic City', 'Northline Studio']],
            ['Meeting', ['Brightwell Legal']],
          ].map(([col, cards]) => (
            <div className="fv-col" key={col}>
              <span className="fv-col-title">{col} <i>{cards.length}</i></span>
              {cards.map((name) => <div className="fv-lead" key={name}><span>{name.slice(0, 2).toUpperCase()}</span><b>{name}</b><small>Consent recorded</small></div>)}
            </div>
          ))}
        </div>
        <div className="fv-foot"><Icon name="shield" size={14} /> Duplicates, opt-ins and exclusions reviewed before outreach</div>
      </div>
    );
  }
  if (id === 'inbox') {
    return (
      <div className="fv-card fv-inbox">
        <div className="fv-head"><b>AI Control Center</b><span className="fv-live"><i /> Listening</span></div>
        <div className="fv-toggle-row"><span>Background replies</span><span className="mock-toggle on"><i /></span></div>
        <div className="fv-toggle-row"><span>Existing unread chats</span><span className="mock-toggle"><i /></span></div>
        <div className="fv-toggle-row"><span>Voice-note transcription</span><span className="mock-toggle on"><i /></span></div>
        <div className="fv-rule-box">
          <div><span className="fv-dot red" /> Human triggers <b>4 phrases</b></div>
          <div className="fv-chips"><span>discount</span><span>refund</span><span>contract</span><span>+1</span></div>
        </div>
        <div className="fv-rule-box">
          <div><span className="fv-dot amber" /> Restricted outgoing <b>6 phrases</b></div>
          <div className="fv-chips"><span>guaranteed</span><span>100%</span><span>free forever</span></div>
        </div>
      </div>
    );
  }
  if (id === 'ai') {
    return (
      <div className="fv-card fv-training">
        <div className="fv-head"><b>Business training</b><span className="pill pill-aqua">Approved</span></div>
        {[
          ['Company identity', 'What we sell and who we help', true],
          ['Offer & pricing guide', 'Approved wording for common questions', true],
          ['Tone of voice', 'Warm, concise, never pushy', true],
          ['Objection handling', 'Draft ready for review', false],
        ].map(([title, note, done]) => (
          <div className="fv-lesson" key={title}>
            <span className={`fv-check ${done ? 'is-done' : ''}`}><Icon name={done ? 'check' : 'edit'} size={13} /></span>
            <div><b>{title}</b><small>{note}</small></div>
          </div>
        ))}
        <div className="fv-test-draft"><span><Icon name="sparkles" size={14} /> Test draft</span><p>“Thanks for asking — our Team plan covers five people and includes…”</p></div>
      </div>
    );
  }
  if (id === 'campaigns') {
    return (
      <div className="fv-card fv-campaign">
        <div className="fv-head"><b>Campaign activity</b><span className="pill pill-aqua">Paused safely</span></div>
        <div className="fv-progress"><span style={{ width: '62%' }} /></div>
        <div className="fv-campaign-stats"><div><b>18</b><small>Reviewed</small></div><div><b>11</b><small>Sent</small></div><div><b>2</b><small>Unconfirmed</small></div><div><b>5</b><small>Waiting</small></div></div>
        <div className="fv-activity-row"><span className="fv-dot green" /><div><b>Opening needs recheck</b><small>Visible matching outgoing message found in verified chat</small></div><span className="pill pill-amber">Review</span></div>
        <div className="fv-activity-row"><span className="fv-dot red" /><div><b>Restricted phrase stopped</b><small>“guaranteed” matched outgoing rule — not sent</small></div><span className="pill pill-neutral">Blocked</span></div>
        <div className="fv-foot"><Icon name="hand" size={14} /> Uncertain sends are never retried blindly</div>
      </div>
    );
  }
  if (id === 'team') {
    return (
      <div className="fv-card fv-team">
        <div className="fv-head"><b>Local workspace access</b><span className="pill pill-indigo">Owner managed</span></div>
        {[['MA', 'Muhammad A.', 'Owner', 'Full workspace control'], ['SK', 'Sana K.', 'Sales', 'Leads, inbox, follow-ups'], ['UR', 'Usman R.', 'Outreach', 'Campaigns & activity'], ['HB', 'Hina B.', 'Trainer', 'Business training']].map(([init, name, role, scope]) => (
          <div className="fv-member" key={name}><span className="fv-avatar">{init}</span><div><b>{name}</b><small>{scope}</small></div><span className="pill pill-neutral">{role}</span></div>
        ))}
        <div className="fv-foot"><Icon name="lock" size={14} /> Salted scrypt password hashes · local action log</div>
      </div>
    );
  }
  return (
    <div className="fv-card fv-backup">
      <div className="fv-head"><b>Workspace snapshots</b><span className="pill pill-green">Integrity checked</span></div>
      {[['Today · 09:30', 'Automatic daily', 'ok'], ['Yesterday · 09:30', 'Automatic daily', 'ok'], ['24 Dec · 14:12', 'Manual owner backup', 'ok']].map(([when, kind]) => (
        <div className="fv-backup-row" key={when}><span className="fv-backup-icon"><Icon name="database" size={17} /></span><div><b>{when}</b><small>{kind}</small></div><span className="pill pill-green"><Icon name="check" size={11} /> Verified</span></div>
      ))}
      <div className="fv-foot"><Icon name="info" size={14} /> Newest 14 kept locally · not encrypted · not uploaded to Scoutdesk</div>
    </div>
  );
}

export default function FeaturesPage() {
  return (
    <>
      <PageHero
        eyebrow="Scoutdesk 1.0 · Product tour"
        title={<>Every tool you need to turn conversations into <em>customers.</em></>}
        lead="Research, WhatsApp follow-up, AI drafting, campaigns, team access and backups in one local workspace — without moving customer data to the cloud."
      >
        <Link href="/download" className="btn btn-primary btn-lg"><Icon name="download" size={18} /> Download for Windows</Link>
        <Link href="/portal?mode=register" className="btn btn-secondary btn-lg">Start free demo <Icon name="arrow" size={17} /></Link>
      </PageHero>

      <div className="feature-jump">
        <div className="container feature-jump-inner">
          <span>Jump to</span>
          {FEATURE_DEEP_DIVES.map((feature) => <a key={feature.id} href={`#${feature.id}`}>{feature.eyebrow}</a>)}
        </div>
      </div>

      {FEATURE_DEEP_DIVES.map((feature, index) => (
        <section className={`section feature-deep ${index % 2 === 1 ? 'feature-deep-alt' : ''}`} id={feature.id} key={feature.id}>
          <div className="container feature-deep-grid">
            <Reveal className="feature-deep-copy">
              <span className="eyebrow">{feature.eyebrow}</span>
              <h2>{feature.title}</h2>
              <p className="lead">{feature.lead}</p>
              <ul className="deep-list">
                {feature.bullets.map((bullet) => (
                  <li key={bullet}><span className="tick"><Icon name="check" size={13} /></span><span>{bullet}</span></li>
                ))}
              </ul>
              <div className="deep-note"><Icon name="info" size={17} /><p>{feature.note}</p></div>
            </Reveal>
            <Reveal className="feature-deep-visual" delay={100}>
              <FeatureVisual id={feature.id} />
            </Reveal>
          </div>
        </section>
      ))}

      <section className="section" style={{ paddingTop: 0 }}>
        <div className="container">
          <p className="table-footnote"><Icon name="info" size={15} /> The 1.0 installer is currently unsigned and customer business data never syncs to the cloud. Online checkout works when a payment provider is configured; otherwise our team activates paid plans. See <Link href="/security">Security</Link> and <Link href="/pricing">Pricing</Link>.</p>
        </div>
      </section>

      <CtaBand
        eyebrow="See it on your own machine"
        title="Install Scoutdesk and bring your first list."
        text="The 1.0 installer is ready for Windows 10 and 11. Verify the checksum, run it, and start a guided demo from the portal."
      />
    </>
  );
}
