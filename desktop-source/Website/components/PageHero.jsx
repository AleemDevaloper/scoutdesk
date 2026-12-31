import Reveal from './Reveal';

export default function PageHero({ eyebrow, title, lead, children, aside = null, tone = 'default' }) {
  return (
    <section className={`page-hero page-hero-${tone}`}>
      <div className="page-hero-bg" aria-hidden="true"><span /><span /><span /></div>
      <div className="container page-hero-inner">
        <div className="page-hero-copy">
          <Reveal>
            {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
            <h1>{title}</h1>
            {lead ? <p className="lead">{lead}</p> : null}
            {children ? <div className="page-hero-actions">{children}</div> : null}
          </Reveal>
        </div>
        {aside ? <Reveal className="page-hero-aside" delay={90}>{aside}</Reveal> : null}
      </div>
    </section>
  );
}
