import Link from 'next/link';
import Brand from './Brand';
import { Icon } from './icons';

const COLUMNS = [
  {
    title: 'Product',
    links: [
      { href: '/features', label: 'Features' },
      { href: '/whatsapp-automation', label: 'WhatsApp automation' },
      { href: '/ai-sales-agents', label: 'AI sales agents' },
      { href: '/solutions', label: 'Solutions' },
      { href: '/pricing', label: 'Pricing' },
    ],
  },
  {
    title: 'Get started',
    links: [
      { href: '/download', label: 'Download for Windows' },
      { href: '/demo', label: 'Book a demo' },
      { href: '/docs', label: 'Documentation' },
      { href: '/resources', label: 'Resources & guides' },
      { href: '/contact', label: 'Contact us' },
    ],
  },
  {
    title: 'Account',
    links: [
      { href: '/portal', label: 'Customer portal' },
      { href: '/portal?mode=register', label: 'Create an account' },
      { href: '/security', label: 'Security & trust' },
      { href: '/about', label: 'About Scoutdesk' },
      { href: '/legal', label: 'Legal centre' },
    ],
  },
];

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-top">
          <div className="footer-brand">
            <Brand light href="/" size={36} />
            <p>The local-first sales workspace for teams that live in conversations. Your pipeline, chats and notes stay on your PC.</p>
            <div className="footer-badges">
              <span><Icon name="monitor" size={14} /> Windows 10/11 x64</span>
              <span><Icon name="database" size={14} /> Local SQLite workspace</span>
              <span><Icon name="shield" size={14} /> Signed-lease licensing</span>
            </div>
          </div>
          <div className="footer-columns">
            {COLUMNS.map((column) => (
              <div key={column.title} className="footer-column">
                <h4>{column.title}</h4>
                {column.links.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
              </div>
            ))}
          </div>
        </div>
        <div className="footer-bottom">
          <p>© 2026 Scoutdesk. All rights reserved. Scoutdesk is independent software, unaffiliated with WhatsApp or Meta.</p>
          <p className="footer-version">Version 1.0 · Built by Muhammad Aleem</p>
        </div>
        <div className="footer-wordmark" aria-hidden="true">scoutdesk</div>
      </div>
    </footer>
  );
}
