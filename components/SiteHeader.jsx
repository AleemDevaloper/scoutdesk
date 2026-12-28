'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import Brand from './Brand';
import { Icon } from './icons';

const LINKS = [
  { href: '/features', label: 'Features' },
  { href: '/whatsapp-automation', label: 'WhatsApp' },
  { href: '/ai-sales-agents', label: 'AI agents' },
  { href: '/solutions', label: 'Solutions' },
  { href: '/pricing', label: 'Pricing' },
  { href: '/download', label: 'Download' },
  { href: '/docs', label: 'Docs' },
];

const COMPANY = [
  { href: '/demo', label: 'Book a demo', note: 'Request a guided demo on your workflow', icon: 'play' },
  { href: '/security', label: 'Security', note: 'How local-first and cloud controls work', icon: 'shield' },
  { href: '/resources', label: 'Resources', note: 'Field guides, release notes and answers', icon: 'book' },
  { href: '/about', label: 'About', note: 'Why we build Scoutdesk this way', icon: 'users' },
  { href: '/contact', label: 'Contact', note: 'Talk to sales or support', icon: 'message' },
  { href: '/legal', label: 'Legal', note: 'Terms, privacy, refunds and acceptable use', icon: 'fileText' },
];

export default function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);
  const [open, setOpen] = useState(false);
  const [companyOpen, setCompanyOpen] = useState(false);
  const [drawerTop, setDrawerTop] = useState(0);
  const moreRef = useRef(null);
  const headerRef = useRef(null);
  const openedByHover = useRef(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 12);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  useEffect(() => { setOpen(false); setCompanyOpen(false); }, [pathname]);

  // The sticky header sits below the announcement bar at the top of the page, so the
  // drawer starts at the header's live bottom edge instead of a fixed offset.
  useEffect(() => {
    if (!open) return undefined;
    const measure = () => {
      const bottom = headerRef.current?.getBoundingClientRect().bottom;
      if (bottom) setDrawerTop(Math.round(bottom));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      setCompanyOpen(false);
      openedByHover.current = false;
      if (moreRef.current?.contains(document.activeElement)) document.activeElement.blur();
    };
    const onPointer = (event) => {
      if (moreRef.current && !moreRef.current.contains(event.target)) setCompanyOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  const isActive = (href) => pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));
  const companyActive = COMPANY.some((item) => isActive(item.href));

  return (
    <>
      <div className="announce">
        <div className="container announce-inner">
          <span className="announce-tag"><Icon name="sparkle" size={12} /> New</span>
          <span>Scoutdesk 1.0 for Windows is ready — always-on inbox, rules and voice notes.</span>
          <Link href="/download" className="announce-link">What&apos;s new <Icon name="arrow" size={14} /></Link>
        </div>
      </div>
      <header ref={headerRef} className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
        <div className="container header-inner">
          <Brand light />
          <nav className="desktop-nav" aria-label="Primary">
            {LINKS.map((link) => (
              <Link key={link.href} href={link.href} className={`nav-link ${isActive(link.href) ? 'is-active' : ''}`} aria-current={isActive(link.href) ? 'page' : undefined}>
                {link.label}
              </Link>
            ))}
            <div
              ref={moreRef}
              className={`nav-more ${companyActive ? 'is-active' : ''} ${companyOpen ? 'is-open' : ''}`.trim()}
              onMouseEnter={() => {
                if (!window.matchMedia?.('(hover: hover)')?.matches) return;
                openedByHover.current = !companyOpen;
                setCompanyOpen(true);
              }}
              onMouseLeave={() => {
                openedByHover.current = false;
                setCompanyOpen(false);
              }}
            >
              <button
                type="button"
                className="nav-link nav-more-btn"
                aria-haspopup="true"
                aria-expanded={companyOpen}
                onClick={() => {
                  // A pointer device already opened the menu on hover; keep it open on that first click
                  // (setCompanyOpen before the click handler runs may not have re-rendered yet).
                  if (openedByHover.current) {
                    openedByHover.current = false;
                    setCompanyOpen(true);
                    return;
                  }
                  setCompanyOpen((value) => !value);
                }}
              >
                Company <Icon name="chevronDown" size={14} />
              </button>
              <div className="nav-dropdown">
                {COMPANY.map((item) => (
                  <Link key={item.href} href={item.href} className="dropdown-item" onClick={() => setCompanyOpen(false)}>
                    <span className="dropdown-icon"><Icon name={item.icon} size={16} /></span>
                    <span>
                      <b>{item.label}</b>
                      <small>{item.note}</small>
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          </nav>
          <div className="header-actions">
            <Link href="/portal" className="nav-link header-signin">Sign in</Link>
            <Link href="/portal?mode=register" className="btn btn-primary btn-sm">Start free demo <Icon name="arrow" size={15} /></Link>
            <button type="button" className="mobile-toggle" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open} aria-controls="mobile-navigation" onClick={() => setOpen((value) => !value)}>
              <Icon name={open ? 'close' : 'menu'} size={22} />
            </button>
          </div>
        </div>
        <span className="header-progress" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />
      </header>

      {open ? (
        <div className="mobile-panel" role="dialog" aria-modal="true" aria-label="Site navigation" style={drawerTop ? { paddingTop: `${drawerTop}px` } : undefined} onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <nav className="mobile-nav" id="mobile-navigation" aria-label="Mobile primary">
            <span className="mobile-label">Product</span>
            {LINKS.map((link) => (
              <Link key={link.href} href={link.href} className={`mobile-link ${isActive(link.href) ? 'is-active' : ''}`}>
                {link.label} <Icon name="arrow" size={17} />
              </Link>
            ))}
            <span className="mobile-label">Company</span>
            {COMPANY.map((item) => (
              <Link key={item.href} href={item.href} className={`mobile-link ${isActive(item.href) ? 'is-active' : ''}`}>
                {item.label} <Icon name="arrow" size={17} />
              </Link>
            ))}
            <div className="mobile-actions">
              <Link href="/portal" className="btn btn-secondary btn-lg">Sign in to portal</Link>
              <Link href="/portal?mode=register" className="btn btn-primary btn-lg">Start free demo <Icon name="arrow" size={17} /></Link>
            </div>
          </nav>
        </div>
      ) : null}
    </>
  );
}
