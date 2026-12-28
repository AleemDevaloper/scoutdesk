import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import SectionHead from '../../../components/SectionHead';
import CtaBand from '../../../components/CtaBand';
import { Icon } from '../../../components/icons';
import { RELEASE_NOTES, RESOURCES_GUIDES } from '../../../lib/content';

export const metadata = {
  title: 'Resources — Field guides and release notes',
  description: 'Practical Scoutdesk guides for a calmer WhatsApp inbox, consent-first outbound and understanding local-first data. Plus 1.0 release notes.',
};

const QUICK_LINKS = [
  { icon: 'download', title: 'Install Scoutdesk 1.0', text: 'Download, checksum and install guide', href: '/download' },
  { icon: 'shield', title: 'Security & data boundary', text: 'What stays local vs in the cloud', href: '/security' },
  { icon: 'card', title: 'Plans & billing', text: 'Compare limits, prices and demo terms', href: '/pricing' },
  { icon: 'lifeBuoy', title: 'Get help', text: 'Contact support or report an issue', href: '/contact?topic=support' },
];

export default function ResourcesPage() {
  return (
    <>
      <PageHero
        eyebrow="Resources & field guides"
        title={<>Better follow-up is a <em>practice.</em></>}
        lead="Short, practical guides to supervised automation: small batches, consent first and a clean desk at the end of the day."
      >
        <a href="#guides" className="btn btn-primary btn-lg">Read the guides <Icon name="arrow" size={17} /></a>
        <Link href="/download" className="btn btn-secondary btn-lg">Download Scoutdesk</Link>
      </PageHero>

      <section className="section resource-quick">
        <div className="container quick-links">
          {QUICK_LINKS.map((item, index) => (
            <Reveal key={item.title} delay={index * 60}>
              <Link href={item.href} className="quick-link">
                <span className="icon-tile soft"><Icon name={item.icon} size={20} /></span>
                <span><b>{item.title}</b><small>{item.text}</small></span>
                <Icon name="arrow" size={16} />
              </Link>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="section section-tint" id="guides">
        <div className="container">
          <SectionHead
            eyebrow="Field guides"
            title={<>Three routines worth <em>stealing.</em></>}
            lead="Each guide takes a few minutes. Open one to see the steps."
          />
          <div className="guides-grid">
            {RESOURCES_GUIDES.map((guide, index) => (
              <Reveal key={guide.id} className="guide-card" delay={index * 80}>
                <div className="guide-cover">
                  <span className="guide-cat">{guide.category}</span>
                  <span className="guide-read"><Icon name="clock" size={14} /> {guide.readTime}</span>
                  <span className="guide-num">0{index + 1}</span>
                </div>
                <div className="guide-body">
                  <h2>{guide.title}</h2>
                  <p>{guide.excerpt}</p>
                  <details className="guide-details">
                    <summary>Read the full guide <span><Icon name="chevronDown" size={16} /></span></summary>
                    <div className="guide-steps">
                      {guide.steps.map((step, stepIndex) => (
                        <div className="guide-step" key={step.heading}>
                          <span>{String(stepIndex + 1).padStart(2, '0')}</span>
                          <div><h4>{step.heading}</h4><p>{step.body}</p></div>
                        </div>
                      ))}
                    </div>
                  </details>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container release-resource-grid">
          <Reveal>
            <span className="eyebrow">Release notes</span>
            <h2>Scoutdesk {RELEASE_NOTES.version}</h2>
            <p className="lead">{RELEASE_NOTES.title}. Highlights from the current Windows build, including the limits you should know.</p>
            <div className="release-resource-list">
              {RELEASE_NOTES.items.map(([title, text], index) => (
                <div className="release-resource-item" key={title}>
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <div><b>{title}</b><p>{text}</p></div>
                </div>
              ))}
            </div>
            <Link href="/download" className="btn btn-primary">Download 1.0 <Icon name="download" size={17} /></Link>
          </Reveal>
          <Reveal delay={100} className="resource-side-card">
            <span className="icon-tile indigo"><Icon name="book" size={23} /></span>
            <h3>Scoutdesk in one sentence</h3>
            <p>A Windows desktop workspace for researching leads, handling WhatsApp conversations and drafting grounded AI replies — with customer records kept on your own PC.</p>
            <ul className="check-list check-list-tight">
              <li><span className="tick"><Icon name="check" size={12} /></span><span>Local SQLite workspace &amp; CRM</span></li>
              <li><span className="tick"><Icon name="check" size={12} /></span><span>Always-on WhatsApp inbox while the PC is active</span></li>
              <li><span className="tick"><Icon name="check" size={12} /></span><span>Rules, human handovers and approved AI drafts</span></li>
              <li><span className="tick"><Icon name="check" size={12} /></span><span>Integrity-checked local backups</span></li>
            </ul>
            <Link href="/features" className="text-link">Take the full product tour <Icon name="arrow" size={15} /></Link>
          </Reveal>
        </div>
      </section>

      <CtaBand
        eyebrow="Put the guides to work"
        title="Open a calmer inbox tomorrow morning."
        text="Install Scoutdesk on Windows, bring a small consented list and start with a guided demo."
      />
    </>
  );
}
