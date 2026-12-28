const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://scoutdesk.app').replace(/\/+$/, '');
// Sub-path hosting (GitHub Pages project sites) lives under a base path, so private areas
// must be disallowed relative to it.
const BASE = (process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '');

export const dynamic = 'force-static';

export default function robots() {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [`${BASE}/portal`, `${BASE}/superadmin`, `${BASE}/api/`],
      },
    ],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
