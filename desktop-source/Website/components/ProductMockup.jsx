import { BrandMark } from './Brand';
import { Icon } from './icons';

/**
 * Pure HTML/CSS illustration of the Scoutdesk desktop workspace. It is intentionally
 * marked as a product preview for assistive tech; the numbers are sample UI values.
 */
export default function ProductMockup() {
  return (
    <div className="mock-stage" role="img" aria-label="Illustration of the Scoutdesk desktop workspace showing the overview, priority follow-ups and AI control centre.">
      <div className="mock-glow mock-glow-a" aria-hidden="true" />
      <div className="mock-glow mock-glow-b" aria-hidden="true" />
      <div className="mock-window" aria-hidden="true">
        <div className="mock-titlebar">
          <span className="mock-dots"><i /><i /><i /></span>
          <span className="mock-address"><Icon name="lock" size={11} /> Preview workspace · 127.0.0.1</span>
          <span className="mock-title-icons"><Icon name="refresh" size={13} /><Icon name="grid" size={13} /></span>
        </div>
        <div className="mock-app">
          <aside className="mock-side">
            <div className="mock-brand"><BrandMark size={24} /><b>Scoutdesk</b></div>
            <div className="mock-search"><Icon name="search" size={12} /> Search tabs…</div>
            <span className="mock-side-label">Workspace</span>
            <span className="mock-item is-active"><Icon name="grid" size={14} /> Overview</span>
            <span className="mock-item"><Icon name="globe" size={14} /> Live browser</span>
            <span className="mock-item"><Icon name="sparkles" size={14} /> AI assistant</span>
            <span className="mock-item"><Icon name="book" size={14} /> Business training</span>
            <span className="mock-side-label">Sales</span>
            <span className="mock-item"><Icon name="search" size={14} /> Research</span>
            <span className="mock-item"><Icon name="users" size={14} /> Leads <em>24</em></span>
            <span className="mock-item"><Icon name="message" size={14} /> WhatsApp <em className="hot">3</em></span>
            <span className="mock-item"><Icon name="inbox" size={14} /> Handovers</span>
            <span className="mock-item"><Icon name="activity" size={14} /> Activity</span>
            <div className="mock-side-foot"><span className="mock-live-dot" /> Local workspace · private</div>
          </aside>

          <div className="mock-main">
            <div className="mock-topbar">
              <div className="mock-crumb"><span>Workspace</span><Icon name="chevronRight" size={11} /><b>Overview</b></div>
              <div className="mock-top-actions">
                <span className="mock-alert"><Icon name="alert" size={11} /> Alerts <b>3</b></span>
                <span className="mock-avatar">MA</span>
              </div>
            </div>

            <div className="mock-banner">
              <div className="mock-banner-copy">
                <span className="mock-overline">Scoutdesk / Sales workspace</span>
                <h3>Your sales workspace</h3>
                <p>Research, reach out and follow up — with your data staying local.</p>
                <div className="mock-banner-btns"><span className="mock-btn mock-btn-primary">Open inbox <Icon name="arrow" size={12} /></span><span className="mock-btn">Review leads</span></div>
              </div>
              <div className="mock-orb"><i /><i /><i /></div>
            </div>

            <div className="mock-stats">
              {[['New leads', '24', '+6 today'], ['In conversation', '12', '4 warm'], ['Human handovers', '3', 'Review now'], ['Meetings booked', '5', 'This week']].map(([label, value, note]) => (
                <div className="mock-stat" key={label}>
                  <span>{label}</span>
                  <b>{value}</b>
                  <small>{note}</small>
                </div>
              ))}
            </div>

            <div className="mock-lower">
              <div className="mock-card mock-leads">
                <div className="mock-card-head"><b>Priority follow-ups</b><span>View all</span></div>
                {[
                  ['HA', 'Harbour Heating', 'Interested in the team plan — asked about onboarding.', 'Warm', 'warm'],
                  ['AC', 'Allish Cosmetics', 'Can you do a discount for 20 seats?', 'Human needed', 'human'],
                  ['CC', 'Cosmetic City', '20% off for 20 seats — can you hold it?', 'Meeting', 'meeting'],
                ].map(([init, name, text, tag, tone]) => (
                  <div className="mock-lead" key={name}>
                    <span className="mock-lead-avatar">{init}</span>
                    <div><b>{name}</b><small>{text}</small></div>
                    <span className={`mock-tag mock-tag-${tone}`}>{tag}</span>
                  </div>
                ))}
              </div>
              <div className="mock-card mock-ai">
                <div className="mock-card-head"><b>AI control centre</b><span className="mock-on"><i /> Listening</span></div>
                <div className="mock-rule"><span>Background replies</span><span className="mock-toggle on"><i /></span></div>
                <div className="mock-rule"><span>Human triggers</span><b>4 phrases</b></div>
                <div className="mock-rule"><span>Restricted outgoing</span><b>6 phrases</b></div>
                <div className="mock-draft">
                  <span className="mock-draft-label"><Icon name="sparkles" size={11} /> Draft ready</span>
                  <p>“Thanks for reaching out! Our team can help with that…”</p>
                  <div className="mock-draft-foot"><span>Paused for review</span><b>Review draft</b></div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mock-float mock-float-a" aria-hidden="true">
        <span className="mock-float-icon aqua"><Icon name="hand" size={17} /></span>
        <div><b>Human handover</b><small>Discount question flagged for review</small></div>
      </div>
      <div className="mock-float mock-float-b" aria-hidden="true">
        <span className="mock-float-icon indigo"><Icon name="shield" size={17} /></span>
        <div><b>Local snapshot ready</b><small>Integrity checked · stored on your PC</small></div>
      </div>
    </div>
  );
}
