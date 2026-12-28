import Reveal from './Reveal';

export default function SectionHead({ eyebrow, title, lead, align = 'center', action = null, children }) {
  return (
    <Reveal className={`section-head section-head-${align}`}>
      <div>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h2>{title}</h2>
        {lead ? <p>{lead}</p> : null}
        {children}
      </div>
      {action ? <div className="section-head-action">{action}</div> : null}
    </Reveal>
  );
}
