import Link from 'next/link';
import PageHero from '../../../components/PageHero';
import Reveal from '../../../components/Reveal';
import { Icon } from '../../../components/icons';
import { LEGAL_SECTIONS } from '../../../lib/content';

export const metadata = {
  title: 'Legal centre — Terms, privacy, acceptable use, billing and refunds',
  description: 'Scoutdesk legal centre: terms of service, acceptable use policy, subscription and billing terms, refund policy, privacy policy, data processing, security disclosure and cookies.',
};

function Block({ block }) {
  const [type, value] = block;
  if (type === 'h') return <h3>{value}</h3>;
  if (type === 'list') return <ul className="legal-list">{value.map((item) => <li key={item}>{item}</li>)}</ul>;
  return <p>{value}</p>;
}

export default function LegalPage() {
  return (
    <>
      <PageHero
        eyebrow="Legal centre · Effective 25 December 2026"
        title={<>Clear terms for a <em>straightforward</em> product.</>}
        lead="How Scoutdesk’s website, desktop software and cloud account services work, what we do with data, and how billing and cancellation operate today. Written in plain language; to be reviewed by qualified counsel before paid subscriptions launch in each market."
      />

      <section className="section legal-main">
        <div className="container legal-grid">
          <aside className="legal-toc" aria-label="On this page">
            <div className="legal-toc-card">
              <span className="eyebrow">On this page</span>
              <nav>
                {LEGAL_SECTIONS.map((section, index) => (
                  <a key={section.id} href={`#${section.id}`}><span>{String(index + 1).padStart(2, '0')}</span>{section.title}</a>
                ))}
              </nav>
              <div className="legal-toc-help">
                <Icon name="mail" size={17} />
                <p>Questions about these policies? <Link href="/contact?topic=privacy">Contact us</Link>.</p>
              </div>
            </div>
          </aside>

          <div className="legal-content">
            <div className="legal-summary">
              <Icon name="info" size={19} />
              <p><b>The short version:</b> your customer records stay local; the cloud holds account and commercial metadata; online checkout works only when a payment provider is enabled, otherwise our team activates after payment; you can cancel at period end; and we publish what is still pending rather than pretending it is done.</p>
            </div>
            {LEGAL_SECTIONS.map((section, index) => (
              <Reveal key={section.id} as="section" className="legal-section" id={section.id}>
                <div className="legal-section-head">
                  <span className="legal-section-num">{String(index + 1).padStart(2, '0')}</span>
                  <div><h2>{section.title}</h2><p>{section.summary}</p></div>
                </div>
                <div className="legal-section-body">
                  {section.blocks.map((block, blockIndex) => <Block key={`${section.id}-${blockIndex}`} block={block} />)}
                </div>
              </Reveal>
            ))}
            <div className="legal-footnote">
              <p>Scoutdesk is independent software and is not affiliated with, endorsed by or sponsored by WhatsApp, Meta or any AI model provider. Last updated 25 December 2026.</p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
