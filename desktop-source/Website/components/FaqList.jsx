import { Icon } from './icons';

export default function FaqList({ items, openFirst = true }) {
  return (
    <div className="faq-list">
      {items.map((item, index) => (
        <details className="faq-item" key={item.q} open={openFirst && index === 0}>
          <summary>
            <span>{item.q}</span>
            <span className="faq-icon" aria-hidden="true"><Icon name="plus" size={16} /></span>
          </summary>
          <div className="faq-answer"><p>{item.a}</p></div>
        </details>
      ))}
    </div>
  );
}
