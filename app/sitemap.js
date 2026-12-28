const SITE = (process.env.NEXT_PUBLIC_SITE_URL || 'https://scoutdesk.app').replace(/\/+$/, '');

const PAGES = [
  ['', '1.0', 'weekly'],
  ['/features', '0.9', 'monthly'],
  ['/whatsapp-automation', '0.9', 'monthly'],
  ['/ai-sales-agents', '0.9', 'monthly'],
  ['/solutions', '0.8', 'monthly'],
  ['/pricing', '0.9', 'daily'],
  ['/demo', '0.8', 'monthly'],
  ['/download', '0.9', 'daily'],
  ['/docs', '0.8', 'weekly'],
  ['/resources', '0.7', 'monthly'],
  ['/security', '0.7', 'monthly'],
  ['/about', '0.6', 'monthly'],
  ['/contact', '0.6', 'monthly'],
  ['/legal', '0.4', 'yearly'],
];

export default function sitemap() {
  return PAGES.map(([path, priority, changeFrequency]) => ({
    url: `${SITE}${path || '/'}`,
    lastModified: new Date(),
    changeFrequency,
    priority: Number(priority),
  }));
}
