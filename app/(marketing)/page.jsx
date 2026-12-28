import Link from 'next/link';
import ProductMockup from '../../components/ProductMockup';
import PricingCards from '../../components/PricingCards';
import Reveal from '../../components/Reveal';
import SectionHead from '../../components/SectionHead';
import FaqList from '../../components/FaqList';
import CtaBand from '../../components/CtaBand';
import { Icon } from '../../components/icons';
import { FAQS, FEATURE_DEEP_DIVES, HOME_PROOF } from '../../lib/content';
import { RELEASE } from '../../lib/release';

export default function HomePage() {
  return (
    <>
      <section className="hero">
        <div className="hero-bg" aria-hidden="true">
          <span className="hero-orb hero-orb-a" /><span className="hero-orb hero-orb-b" /><span className="hero-orb hero-orb-c" />
          <span className="hero-grid" />
        </div>
        <div className="container hero-inner">
          <div className="hero-copy">
            <Reveal>
              <span className="hero-badge">
                <span className="badge-dot" /> Scoutdesk {RELEASE.version} for Windows is here
                <span className="badge-sep" /> <span className="badge-link">Local-first sales workspace <Icon name="arrow" size={13} /></span>
              </span>
              <h1>Your sales conversations, <em>under your control.</em></h1>
              <p className="hero-lead">
                Scoutdesk is the local-first Windows workspace for consent-first outreach. Research leads, watch WhatsApp Web, reply with AI trained on your business — and keep every customer record on your own PC.
              </p>
              <div className="hero-actions">
                <Link href="/download" className="btn btn-primary btn-lg"><Icon name="download" size={18} /> Download for Windows</Link>
                <Link href="/portal?mode=register" className="btn btn-secondary btn-lg">Start free demo <Icon name="arrow" size={17} /></Link>
              </div>
              <ul className="hero-points">
                <li><Icon name="checkCircle" size={17} /> Local SQLite workspace</li>
                <li><Icon name="checkCircle" size={17} /> Human handover built in</li>
                <li><Icon name="checkCircle" size={17} /> Guided demo</li>
              </ul>
            </Reveal>
          </div>
          <Reveal className="hero-visual" delay={120}>
            <ProductMockup />
          </Reveal>
        </div>
        <div className="container hero-trust">
          <Reveal>
            <div className="hero-trust-inner">
              <span className="trust-label">Built for the way modern sales teams actually work</span>
              <div className="trust-items">
                <span><Icon name="monitor" size={17} /> Windows 10 &amp; 11 x64</span>
                <span><Icon name="database" size={17} /> Records stay local</span>
                <span><Icon name="hand" size={17} /> Consent-first outreach</span>
                <span><Icon name="sparkles" size={17} /> Bring your own AI key</span>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className="proof-strip">
        <div className="container proof-grid">
          {HOME_PROOF.map((item, index) => (
            <Reveal key={item.title} delay={index * 70} className="proof-item">
              <span className="proof-icon"><Icon name={item.icon} size={21} /></span>
              <div><b>{item.title}</b><p>{item.text}</p></div>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="section section-tint">
        <div className="container">
          <SectionHead
            eyebrow="One workspace, end to end"
            title={<>Everything you need to find, win and <em>keep</em> the conversation.</>}
            lead="Six connected surfaces replace the tab-juggling — each designed to stop at uncertainty rather than guess."
            action={<Link href="/features" className="btn btn-secondary">Explore all features <Icon name="arrow" size={16} /></Link>}
          />
          <div className="feature-bento">
            {FEATURE_DEEP_DIVES.map((feature, index) => (
              <Reveal key={feature.id} className={`bento-card bento-${index === 0 || index === 3 ? 'wide' : 'std'} bento-${feature.id}`} delay={(index % 3) * 70}>
                <div className="bento-top">
                  <span className={`icon-tile ${['indigo', 'aqua', 'violet', 'amber', 'blue', 'teal'][index]}`}><Icon name={feature.icon} size={22} /></span>
                  <span className="bento-eyebrow">{feature.eyebrow}</span>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.lead}</p>
                <ul className="bento-list">
                  {feature.bullets.slice(0, 2).map((bullet) => <li key={bullet}><Icon name="check" size={13} /> {bullet}</li>)}
                </ul>
                <Link href={`/features#${feature.id}`} className="text-link">See how it works <Icon name="arrow" size={15} /></Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section local-section">
        <div className="container local-grid">
          <Reveal>
            <span className="eyebrow">Local-first by architecture</span>
            <h2>Your customer data stays <em>on your PC.</em> Full stop.</h2>
            <p className="lead">
              Leads, chats, notes and AI history live in a local SQLite workspace. The Scoutdesk cloud handles your account, licence and commercial metadata — never your customer conversations.
            </p>
            <ul className="check-list">
              <li><span className="tick"><Icon name="check" size={13} /></span><div><b>Readable offline</b><span>Your records stay accessible when the internet drops or a subscription lapses.</span></div></li>
              <li><span className="tick"><Icon name="check" size={13} /></span><div><b>Integrity-checked local snapshots</b><span>Daily backups verify each copy before it can replace the live database.</span></div></li>
              <li><span className="tick"><Icon name="check" size={13} /></span><div><b>No customer data in licensing calls</b><span>Activation and lease checks carry device and licence metadata only — never leads or messages.</span></div></li>
            </ul>
            <Link href="/security" className="btn btn-secondary">Read the security model <Icon name="arrow" size={16} /></Link>
          </Reveal>
          <Reveal delay={120} className="local-visual">
            <div className="datamap-card">
              <div className="datamap-head"><span className="datamap-dot" /> Data map</div>
              <div className="datamap-row datamap-local">
                <span className="datamap-icon"><Icon name="hardDrive" size={19} /></span>
                <div><b>On your Windows PC</b><small>Your SQLite workspace</small></div>
                <span className="pill pill-indigo">Private</span>
              </div>
              <div className="datamap-tags">
                {['Leads & contacts', 'WhatsApp history', 'Notes & bookings', 'Sales pipeline', 'AI conversations', 'Local backups'].map((tag) => <span key={tag}>{tag}</span>)}
              </div>
              <div className="datamap-divider"><span>What the cloud receives</span></div>
              <div className="datamap-row datamap-cloud">
                <span className="datamap-icon"><Icon name="globe" size={19} /></span>
                <div><b>Scoutdesk cloud</b><small>Account &amp; licensing metadata only</small></div>
                <span className="pill pill-neutral">Minimal</span>
              </div>
              <div className="datamap-tags">
                {['User & org', 'Plan & licence', 'Subscription', 'Device public key', 'Audit events'].map((tag) => <span key={tag}>{tag}</span>)}
              </div>
            </div>
            <div className="float-stat float-stat-a"><b>0</b><span>customer chats stored in our cloud</span></div>
            <div className="float-stat float-stat-b"><b>14</b><span>local snapshots kept automatically</span></div>
          </Reveal>
        </div>
      </section>

      <section className="section pricing-section" id="pricing">
        <div className="container">
          <SectionHead
            eyebrow="Simple, transparent pricing"
            title={<>Start with a demo. Upgrade when it <em>earns</em> its place.</>}
            lead="Every paid plan includes the full local-first workspace. Pick the team size, AI usage and offline grace that fit how you work."
          />
          <PricingCards compact />
        </div>
      </section>

      <section className="section faq-section">
        <div className="container faq-grid">
          <div>
            <span className="eyebrow">Straight answers</span>
            <h2>Questions we would ask <em>too.</em></h2>
            <p className="lead">Straight answers about what stays local, what works offline and how billing works today.</p>
            <div className="faq-side-card">
              <Icon name="info" size={20} />
              <div><b>How payment works today.</b><p>When a payment provider is enabled you can check out from the portal. Otherwise our team verifies payment and activates your plan. Demos are always free to request.</p></div>
            </div>
            <Link href="/contact?topic=sales" className="btn btn-secondary">Ask us anything <Icon name="arrow" size={16} /></Link>
          </div>
          <FaqList items={FAQS} />
        </div>
      </section>

      <CtaBand />
    </>
  );
}
