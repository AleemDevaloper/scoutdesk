import Link from '@/Link.jsx';

export function BrandMark({ size = 34 }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size, borderRadius: Math.round(size * 0.28) }} aria-hidden="true">
      <svg viewBox="0 0 64 64" width={size} height={size} role="presentation">
        <path d="M49 14H27c-16 0-20 21-5 25l8-8H26c-6 0-5-8 1-8h13zM15 50h22c16 0 20-21 5-25l-8 8h4c6 0 5 8-1 8H24z" fill="white" />
        <path d="m26 38 5-13 8-2-3 8z" fill="#72fff0" />
      </svg>
    </span>
  );
}

export default function Brand({ href = '/', light = false, size = 34, sub = '', className = '' }) {
  const content = (
    <>
      <BrandMark size={size} />
      <span className="brand-word">scoutdesk</span>
      {sub ? <span className="brand-sub">{sub}</span> : null}
    </>
  );
  const cls = `brand ${light ? 'brand-light' : ''} ${className}`.trim();
  if (href) return <Link href={href} className={cls} aria-label="Scoutdesk home">{content}</Link>;
  return <span className={cls}>{content}</span>;
}
