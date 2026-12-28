import Link from 'next/link';
import { Icon } from './icons';
import Reveal from './Reveal';

export default function CtaBand({
  eyebrow = 'Ready when you are',
  title = <>Give every conversation a calmer, <em>faster</em> follow-up.</>,
  text = 'Install Scoutdesk on Windows, start with a guided demo, and keep every customer record on a machine you control.',
  primary = { href: '/portal?mode=register', label: 'Create an account' },
  secondary = { href: '/download', label: 'Download for Windows' },
  note = 'Free guided demo · No card required · Online checkout when a payment provider is enabled',
}) {
  return (
    <section className="cta-section">
      <div className="container">
        <Reveal>
          <div className="cta-band">
            <div className="cta-mesh" aria-hidden="true"><span /><span /></div>
            <div className="cta-copy">
              <span className="eyebrow eyebrow-light">{eyebrow}</span>
              <h2>{title}</h2>
              <p>{text}</p>
              <div className="cta-actions">
                <Link href={primary.href} className="btn btn-white btn-lg">{primary.label} <Icon name="arrow" size={17} /></Link>
                {secondary ? <Link href={secondary.href} className="btn btn-ghost-light btn-lg">{secondary.label}</Link> : null}
              </div>
              {note ? <small>{note}</small> : null}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
