import './globals.css';
import './styles/marketing.css';
import './styles/pages.css';
import './styles/pages-2.css';
import './styles/portal.css';
import './styles/admin.css';
import './styles/redesign.css';

export const metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'),
  title: {
    default: 'Scoutdesk — The local-first sales workspace for WhatsApp conversations',
    template: '%s · Scoutdesk',
  },
  description:
    'Scoutdesk is a Windows desktop sales workspace for consent-first outreach, an always-on WhatsApp inbox, grounded AI drafts and a local CRM that stays on your PC.',
  applicationName: 'Scoutdesk',
  keywords: ['Scoutdesk', 'WhatsApp CRM', 'local-first sales software', 'Windows sales workspace', 'AI sales assistant', 'consent-first outreach'],
  authors: [{ name: 'Muhammad Aleem' }],
  creator: 'Scoutdesk',
  openGraph: {
    type: 'website',
    siteName: 'Scoutdesk',
    title: 'Scoutdesk — Your sales conversations, under your control',
    description:
      'A local-first Windows workspace for lead research, consent-first WhatsApp outreach and AI replies that know when to hand over to a human.',
    url: '/',
    locale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Scoutdesk — Your sales conversations, under your control',
    description: 'Local-first sales workspace for Windows: CRM, WhatsApp inbox, grounded AI drafts and guardrailed campaigns.',
  },
  robots: { index: true, follow: true },
  icons: { icon: '/icon.svg', shortcut: '/icon.svg', apple: '/icon.svg' },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#4054e8',
  colorScheme: 'light',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <a href="#main-content" className="skip-link">Skip to main content</a>
        {children}
      </body>
    </html>
  );
}
