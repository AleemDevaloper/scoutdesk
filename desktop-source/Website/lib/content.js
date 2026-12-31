// Shared, honest marketing content. Commercial plan values come from the live Laravel API;
// FALLBACK_PLANS mirrors the editable launch catalog only so pricing stays useful if the API is unreachable.

export const FALLBACK_PLANS = [
  {
    id: 'fallback-solo', code: 'solo', name: 'Solo', description: 'For one salesperson who wants a faster, local-first follow-up desk.',
    limits: { users: 1, devices: 1, ai_monthly_tokens: 250000, campaigns: 5 }, offline_grace_hours: 24, features: ['research', 'leads', 'whatsapp_inbox', 'ai_assistant', 'campaigns'], trial_days: 14,
    prices: [{ interval: 'month', currency: 'USD', amount_minor: 2900 }, { interval: 'year', currency: 'USD', amount_minor: 29000 }],
  },
  {
    id: 'fallback-team', code: 'team', name: 'Team', description: 'For small sales teams sharing a workspace, with more campaigns and AI usage.',
    limits: { users: 5, devices: 3, ai_monthly_tokens: 1500000, campaigns: 25 }, offline_grace_hours: 48, features: ['research', 'leads', 'whatsapp_inbox', 'ai_assistant', 'campaigns', 'team_workspace', 'handover_holds'], trial_days: 14,
    prices: [{ interval: 'month', currency: 'USD', amount_minor: 7900 }, { interval: 'year', currency: 'USD', amount_minor: 79000 }],
  },
  {
    id: 'fallback-scale', code: 'scale', name: 'Scale', description: 'For growing outbound teams that need higher limits and longer offline grace.',
    limits: { users: 20, devices: 10, ai_monthly_tokens: 6000000, campaigns: 100 }, offline_grace_hours: 72, features: ['research', 'leads', 'whatsapp_inbox', 'ai_assistant', 'campaigns', 'team_workspace', 'handover_holds', 'multi_workspace'], trial_days: 14,
    prices: [{ interval: 'month', currency: 'USD', amount_minor: 19900 }, { interval: 'year', currency: 'USD', amount_minor: 199000 }],
  },
];

export const PLAN_COPY = {
  solo: { tagline: 'For solo sellers', ribbon: '', highlight: 'One calm desk for every conversation.', features: ['1 team member, 1 device', '5 active campaigns', '250k AI tokens / month', '24-hour offline grace'] },
  team: { tagline: 'For small sales teams', ribbon: 'Most popular', highlight: 'Shared workspace with guardrails built in.', features: ['Up to 5 team members, 3 devices', '25 active campaigns', '1.5M AI tokens / month', '48-hour offline grace'] },
  scale: { tagline: 'For growing outbound teams', ribbon: '', highlight: 'More room for volume, people and recovery.', features: ['Up to 20 team members, 10 devices', '100 active campaigns', '6M AI tokens / month', '72-hour offline grace'] },
  trial: { tagline: 'Guided demo', ribbon: '', highlight: 'Try the full workspace before choosing a plan.', features: ['Time-boxed full-feature evaluation', 'Demo length set by Scoutdesk', 'One demo per organisation', 'License key issued on request'] },
};

export const FEATURE_LABELS = {
  research: 'Lead research', leads: 'Lead workspace', whatsapp_inbox: 'WhatsApp inbox', ai_assistant: 'AI assistant',
  campaigns: 'Campaigns', team_workspace: 'Team workspace', handover_holds: 'Human handover holds', multi_workspace: 'Multiple isolated workspaces',
};

export const FAQS = [
  {
    q: 'Is my customer data stored in the cloud?',
    a: 'No. Leads, contacts, chats, notes and AI history live in the local SQLite workspace on your Windows PC. The cloud stores account and commercial metadata only: users, organisations, plans, trials, subscriptions, licences, device public keys and audit events.',
  },
  {
    q: 'Does Scoutdesk work without an internet connection?',
    a: 'Your records and reports stay available offline; WhatsApp Web, live replies and AI calls need a connection. A signed lease keeps licensed features working during offline grace, then the app moves to read-only restricted mode without deleting local data.',
  },
  {
    q: 'Is the Windows installer code-signed?',
    a: 'Not yet. Scoutdesk 1.0 is distributed as an unsigned installer, so Windows SmartScreen may show an unknown-publisher warning. Every download publishes its exact SHA-256 checksum so you can verify the file. Authenticode signing is planned before general availability.',
  },
  {
    q: 'Can Scoutdesk message people who have not opted in?',
    a: 'No. Scoutdesk is consent-first: campaigns require reviewed duplicates, opt-ins and exclusions, content previews and a consenting test phone. Automated replies pause on human triggers and unconfirmed sends. You remain responsible for permission and local messaging rules.',
  },
  {
    q: 'How do demos, billing and cancellation work?',
    a: 'Create a verified account and request a demo from the portal. Monthly and annual prices are on the Pricing page. When a payment provider is enabled you can check out online; otherwise our team confirms payment and activates your subscription and licence. Active subscriptions can be cancelled at period end from the portal.',
  },
];

export const HOME_PROOF = [
  { icon: 'database', title: 'Local by architecture', text: 'Leads, chats and notes stay in your workspace.' },
  { icon: 'hand', title: 'Human-in-the-loop', text: 'AI replies pause when a person is needed.' },
  { icon: 'monitor', title: 'Built for Windows', text: 'A dedicated desktop workspace in 1.0.' },
  { icon: 'backup', title: 'Daily local snapshots', text: 'Verified copies, newest 14 kept on your PC.' },
];

export const FEATURE_DEEP_DIVES = [
  {
    id: 'research', icon: 'search', eyebrow: 'Research & leads', title: 'Find the right conversations before you start one.',
    lead: 'Bring a trusted list, research public websites in a controlled browser and keep every prospect in one local pipeline.',
    bullets: ['Import a trusted XLSX with names and country-code phone numbers', 'Review duplicates, opt-ins and exclusions before outreach', 'Track stages from New to Won or Lost on one board'],
    note: 'An available number is not permission to contact — consent stays visible while you work.',
  },
  {
    id: 'inbox', icon: 'inbox', eyebrow: 'Always-on WhatsApp inbox', title: 'Answer quickly without being chained to your desk.',
    lead: 'Scoutdesk watches eligible WhatsApp Web chats from the system tray and drafts replies from your approved business context.',
    bullets: ['Set an assistant identity and company instructions once', 'Route sensitive chats to a human with trigger phrases', 'Review handovers, pending items and unconfirmed sends in one place'],
    note: 'WhatsApp Web can change without notice. Scoutdesk is independent software, unaffiliated with WhatsApp or Meta.',
  },
  {
    id: 'ai', icon: 'sparkles', eyebrow: 'AI that knows your business', title: 'Useful drafts, grounded in the way you actually sell.',
    lead: 'Approve business training, review lessons and test drafts before enabling replies. Memory stays local — your documents do not train third-party models.',
    bullets: ['Train on your offer, tone and approved documents', 'Bring your own OpenRouter key or use your organisation AI gateway', 'Opt in to voice-note transcription with an audio-capable model'],
    note: 'Model quality, audio support and pricing vary by provider. Check important facts and commitments yourself.',
  },
  {
    id: 'campaigns', icon: 'send', eyebrow: 'Guardrailed campaigns', title: 'Outreach that pauses before it guesses.',
    lead: 'Run campaigns from a reviewed, consented list with previews, approvals and clear activity logs.',
    bullets: ['Start with one consenting test phone and a reviewed preview', 'Check activity instead of re-running a pitch', 'Recheck an unconfirmed opening only against a visible matching message'],
    note: 'A visible matching message is not proof of delivery or reading, and identical earlier messages can also match.',
  },
  {
    id: 'team', icon: 'users', eyebrow: 'Team workspace', title: 'Bring your team in without moving your data out.',
    lead: 'Owner and role-based local accounts let staff share one Windows workspace while sensitive grants stay under owner control.',
    bullets: ['Owner-managed staff accounts with salted scrypt hashes', 'Role grants for sales, outreach, training and research', 'Action log showing who changed what'],
    note: 'Local workspace sign-in is not a substitute for Windows account security. Lock your PC when away.',
  },
  {
    id: 'resilience', icon: 'hardDrive', eyebrow: 'Built-in safety net', title: 'Your records survive a bad afternoon.',
    lead: 'Scoutdesk snapshots your local SQLite database, verifies each copy and keeps your workspace history under your control.',
    bullets: ['Automatic daily snapshots plus on-demand owner backups', 'Integrity check before a copy replaces the live workspace', 'Newest 14 snapshots kept locally'],
    note: 'Local snapshots are unencrypted and are not uploaded to Scoutdesk. Keep private off-device copies.',
  },
];

export const SOLUTIONS = [
  {
    icon: 'user', name: 'Solo founders & owner-sellers', tag: 'Best fit: Solo',
    pain: 'You are the whole sales team, so follow-ups slip while you work.',
    withScoutdesk: ['Keep leads and chats in one desktop workspace', 'Let approved AI drafts handle first replies while you are busy', 'Keep your pipeline on your own PC'],
  },
  {
    icon: 'users', name: 'Small sales teams (2–10 people)', tag: 'Best fit: Team',
    pain: 'Everyone tracks conversations differently and handovers get lost.',
    withScoutdesk: ['Give each person a role in a shared local workspace', 'Standardise offers, phrases and handover rules', 'Review activity and handovers in one place'],
  },
  {
    icon: 'target', name: 'Lead-gen & appointment-setting agencies', tag: 'Best fit: Team or Scale',
    pain: 'Client data is sensitive and one careless blast can harm a number.',
    withScoutdesk: ['Run consent-first campaigns with reviewed lists and logs', 'Recheck uncertain sends instead of retrying blindly', 'Isolate each client in named local workspaces'],
  },
  {
    icon: 'building', name: 'Service businesses that sell in chat', tag: 'Best fit: Team',
    pain: 'Clinics, real-estate teams and B2B services answer the same questions all day.',
    withScoutdesk: ['Answer common questions from approved training', 'Pause for humans on price, contracts or anything sensitive', 'Keep history, notes and follow-ups beside every chat'],
  },
];

export const RESOURCES_GUIDES = [
  {
    id: 'inbox-routine', category: 'Playbook', readTime: '3 min read', title: 'The 15-minute daily WhatsApp inbox routine',
    excerpt: 'A calm, repeatable start to the day: check the workspace, clear what needs a human, then prepare a small batch.',
    steps: [
      { heading: 'Minutes 0–3 · Check health', body: 'Open Scoutdesk from the tray and confirm the inbox says Listening. Review Alerts, Handovers and Unconfirmed sends before touching any campaign.' },
      { heading: 'Minutes 3–9 · Triage human work', body: 'Answer questions flagged by human triggers first, then release each hold. Clear Upcoming items that are not real opportunities.' },
      { heading: 'Minutes 9–15 · Prepare and close cleanly', body: 'Pause monitoring and clear unsent drafts. Import only consented contacts, prepare a small batch, take a fresh backup if you are done, and leave the PC awake only while monitoring should run.' },
    ],
  },
  {
    id: 'consent-checklist', category: 'Checklist', readTime: '2 min read', title: 'Consent-first outbound: check before you press send',
    excerpt: 'Automation should make good salespeople faster, not make spam faster.',
    steps: [
      { heading: '1. Permission before contact', body: 'Message only people who opted in or where you have a clear lawful basis. A number being on WhatsApp is not consent, and opt-outs must be honoured everywhere.' },
      { heading: '2. A small, reviewed list', body: 'Import only Name and Phone with country code. Remove duplicates and excluded numbers, check availability without sending, and start with one consenting test phone.' },
      { heading: '3. Approved words only', body: 'Set offers, rules and restricted phrases in the AI Control Center. Human triggers hand over; restricted phrases block a send. Keep human review because substring checks cannot catch every paraphrase.' },
    ],
  },
  {
    id: 'local-first', category: 'Explainer', readTime: '2 min read', title: 'What "local-first" means for your sales data',
    excerpt: 'What stays on your PC, what the cloud handles, and the honest limits of both.',
    steps: [
      { heading: 'What lives on your Windows PC', body: 'Your SQLite workspace — leads, contacts, WhatsApp history, notes, campaign activity, AI conversations and settings — stays under your Windows profile. Named workspaces keep separate databases, and local snapshots give you a rollback point.' },
      { heading: 'What the cloud handles', body: 'Account, organisation and team membership; plans, trials, subscriptions and licences; device public keys; signed leases; encrypted AI provider credentials; usage metadata; payments and audit events. Customer chats and leads are never sent.' },
      { heading: 'The honest limits', body: 'Your records remain readable if a subscription lapses or the internet drops, and expiry never deletes data. But anyone with full access to your Windows account can copy local files, and local snapshots are unencrypted. Use a dedicated Windows user, lock your screen and keep private backups.' },
    ],
  },
];

export const RELEASE_NOTES = {
  version: '1.0',
  title: 'First public release',
  date: 'Current Windows build',
  items: [
    ['Local-first workspace', 'Leads, contacts, pipeline, notes and conversation history live in a local SQLite workspace on your PC.'],
    ['Guardrailed WhatsApp inbox', 'Approve business training and rules first. Human-trigger phrases pause automation, and restricted outgoing phrases stop a send before it leaves.'],
    ['Campaigns and recovery', 'Run reviewed, consented campaigns with previews. Unconfirmed sends are resolved only from a visible matching message, never retried blindly.'],
    ['Licensing and updates', 'Signed leases, offline grace, read-only restricted mode and integrity-checked local backups are built in. The installer is currently unsigned; verify the published SHA-256.'],
  ],
};

export const CONTACT_TOPICS = [
  { value: 'sales', label: 'Plans, pricing & demos' },
  { value: 'support', label: 'Product support' },
  { value: 'partnership', label: 'Partnerships' },
  { value: 'privacy', label: 'Privacy & data requests' },
  { value: 'security', label: 'Security report' },
  { value: 'other', label: 'Something else' },
];

export const LEGAL_SECTIONS = [
  {
    id: 'scope', title: 'Who we are and what this covers', summary: 'Plain-language terms for using Scoutdesk’s website, desktop software and cloud account services.',
    blocks: [
      ['p', 'Scoutdesk is a Windows desktop sales workspace developed by Muhammad Aleem (Zylvoo), Pakistan (“Scoutdesk”, “we”, “us”). These terms govern your use of the Scoutdesk website, desktop application, customer portal and cloud account and licensing services (together, the “Services”).'],
      ['p', 'If you use Scoutdesk for an organisation, you confirm that you are authorised to accept these terms for that organisation. If you do not agree, do not use the Services.'],
      ['p', 'Effective date: 26 December 2026. These policies are written for clarity and should be reviewed by qualified counsel before paid subscriptions launch in each market.'],
    ],
  },
  {
    id: 'terms', title: 'Terms of Service', summary: 'Your licence to use Scoutdesk, account responsibilities and the limits of our responsibility.',
    blocks: [
      ['h', 'Licence to use'],
      ['p', 'With a valid licence or active demo, we grant you a personal, non-exclusive, non-transferable, revocable licence to install and use Scoutdesk on the number of devices allowed by your plan. You may not resell, sublicense, reverse engineer or circumvent licensing or security controls, except where applicable law expressly allows it.'],
      ['h', 'Your account'],
      ['p', 'Customer accounts require a valid email address and email verification, and passwords must be at least 12 characters. You are responsible for keeping your password, licence keys and device access secure, and for all activity under your account or organisation. Tell us promptly if you believe an account or licence has been compromised.'],
      ['h', 'Third-party services'],
      ['p', 'Scoutdesk can connect to WhatsApp Web and AI or business-data providers you or your organisation choose. Your use of those services is governed by their own terms and privacy policies. Scoutdesk is independent software, not affiliated with, endorsed by or sponsored by WhatsApp, Meta or any AI model provider.'],
      ['h', 'Availability and liability'],
      ['p', 'We work to keep the Services available and secure but do not guarantee uninterrupted or error-free operation. We may update, improve or retire features, and will give reasonable notice of material changes that reduce paid functionality. Scoutdesk is a productivity tool: it does not guarantee sales results, message delivery, reply accuracy or uninterrupted WhatsApp access. To the maximum extent permitted by law, the Services are provided “as is”, and our total aggregate liability for any claim is limited to the amount you paid us for Scoutdesk in the twelve months before the event giving rise to the claim. Nothing in these terms excludes liability that cannot lawfully be excluded.'],
    ],
  },
  {
    id: 'acceptable-use', title: 'Acceptable Use Policy', summary: 'What you may and may not do with Scoutdesk, especially around messaging consent and automation.',
    blocks: [
      ['p', 'Scoutdesk exists to help people follow up with contacts who want to hear from them. You must use it lawfully and respectfully.'],
      ['h', 'You must'],
      ['list', ['Have a lawful basis and any required consent before messaging a contact, and honour opt-outs and do-not-contact requests promptly.', 'Follow the WhatsApp Business Terms, Meta policies and all applicable marketing, privacy, anti-spam and data-protection laws.', 'Review AI-generated content before relying on it, especially pricing, product claims, contracts or binding commitments.', 'Keep backups of important local data and use reasonable security on the Windows device that holds your workspace.']],
      ['h', 'You must not'],
      ['list', ['Send unsolicited bulk messages, spam, deceptive or harassing content, or messages to purchased lists without valid consent.', 'Automate conversations in regulated areas such as medical, legal, financial or credit advice without qualified human review.', 'Probe, scan, bypass or overload our systems, licence checks, rate limits or other users’ accounts.', 'Upload malware, attempt unauthorised access, resell access without our written permission, or violate the rights of others.']],
      ['p', 'We may suspend or revoke access where we reasonably believe this policy has been breached or where suspension is needed to protect people, systems or the platform. Where practical, we will explain the reason and give you a chance to export your local data, which remains on your own device.'],
    ],
  },
  {
    id: 'billing', title: 'Subscriptions, billing & cancellation', summary: 'How plans, demos, renewals and cancellations work — including when online checkout is not enabled.',
    blocks: [
      ['h', 'Plans and intervals'],
      ['p', 'Paid plans are offered monthly and annually at the prices shown on the Pricing page or in your order confirmation. Annual plans are billed once for a 12-month period. Amounts are charged in the currency confirmed to you, exclusive of any taxes we are required to add.'],
      ['h', 'Activation and payment'],
      ['p', 'When Scoutdesk has enabled a payment provider for your currency, you can start checkout from the customer portal and the subscription activates only after the provider confirms payment to our server. Otherwise, you choose a plan, create an account and talk to our team; a paid subscription is activated only after we verify your payment and record a reference. Scoutdesk never collects or stores card details.'],
      ['h', 'Renewal and cancellation'],
      ['p', 'When online billing is enabled, subscriptions renew at the end of each billing period unless cancelled before the renewal date, and we will give clear advance notice of any price change that affects you. Until then, our team will contact you before a paid period ends to arrange renewal. You can cancel an active paid subscription from the portal; cancellation takes effect at the end of the current paid period, and your licence remains usable through the time you have paid for. Cancelling never deletes local data on your PC.'],
      ['h', 'Demos'],
      ['p', 'Demo access may be time-limited and is generally limited to one demo per organisation. Demo length is set by Scoutdesk and can be adjusted by our team. Demos do not convert automatically into paid subscriptions.'],
    ],
  },
  {
    id: 'refunds', title: 'Refund Policy', summary: 'When refunds are available and how to request one.',
    blocks: [
      ['p', 'We want you to choose Scoutdesk for the right reasons. Because the desktop software can be evaluated through a demo before you pay, paid periods are generally non-refundable once activated, except as described below or where required by law.'],
      ['h', 'Refunds we will honour'],
      ['list', ['Duplicate, accidental or unauthorised charges — contact us and we will investigate and refund any amount not properly due.', 'A charged subscription that was never activated or could not be used because of a verified fault on our side, if reported within 14 days of the charge.', 'Statutory cancellation or refund rights that apply in your country and cannot be excluded by contract.']],
      ['h', 'Refunds we do not normally provide'],
      ['list', ['Change of mind after a paid period has started, where a demo was available and the software worked as described.', 'Unused time after a cancellation that takes effect at period end, except where required by law.', 'Losses caused by third-party services such as WhatsApp, Meta or AI providers changing availability or policies.']],
      ['h', 'How to request a refund'],
      ['p', 'Contact us through the contact form with the topic “Plans, pricing & demos” or “Privacy & data requests”, including your organisation name, payment reference and the email on your account. Approved refunds are returned through the original payment method where possible. We aim to respond within ten business days.'],
    ],
  },
  {
    id: 'privacy', title: 'Privacy Policy', summary: 'What personal data we process in the cloud, why, and the choices you have.',
    blocks: [
      ['h', 'Our privacy promise in one sentence'],
      ['p', 'Scoutdesk’s cloud processes commercial and account metadata needed to run your subscription and licence; your customer conversations and business records remain on your own PC, under your control.'],
      ['h', 'Data we process in the cloud'],
      ['list', ['Account data: name, email address, hashed password, email-verification status, organisation name and role.', 'Commercial data: plan selections, demo requests, subscription status, billing interval, payment references, licence status, device labels and public keys, and encrypted provider-credential ciphertext assigned by administrators.', 'Usage and security data: login and token metadata, audit events, IP-based rate-limit signals, and contact-form submissions you send us.', 'Support data: information you include when you contact us. Please do not send customer lists, WhatsApp chat exports or other sensitive business records through the contact form.']],
      ['h', 'Why we use it'],
      ['p', 'We use this data to provide and secure the Services, manage accounts, licences, demos and subscriptions, respond to enquiries, prevent fraud and abuse, and meet legal obligations. We do not sell personal data, and we do not use your local business records for advertising or AI training.'],
      ['h', 'Your choices and rights'],
      ['p', 'Depending on where you live, you may have rights to access, correct, export, delete or object to processing of your personal data, and to withdraw consent. Contact us to make a request; we may need to verify your identity first. You can also complain to your local data-protection authority.'],
      ['h', 'Retention'],
      ['p', 'We keep account and licence records while your account is active and for as long as needed to meet legal, accounting and security obligations. Contact messages are kept for up to 24 months unless they become part of a customer relationship. Expired sessions and device challenges are purged on a schedule.'],
    ],
  },
  {
    id: 'data-processing', title: 'Data Processing & Customer Business Data', summary: 'Who controls what: you control local customer data; we act as a processor for limited account data.',
    blocks: [
      ['p', 'Where you use Scoutdesk to manage your own customers, you are the controller of those customer records, and they remain on your Windows device. Scoutdesk does not receive them through licensing, telemetry or account endpoints, and cannot access, recover or delete them remotely.'],
      ['p', 'For cloud account data, Scoutdesk acts as a controller for our own customer relationships. Where an organisation invites team members, the owner determines which members and roles exist; the portal lets owners and admins manage those memberships.'],
      ['p', 'Subprocessors: we rely on service providers for hosting, email delivery, database and cache infrastructure, object storage and security monitoring. We choose providers with appropriate safeguards and will publish an up-to-date list before paid subscriptions launch. We do not transfer customer business data to subprocessors because we do not hold it. Cloud metadata may be processed outside your country; where required, we use appropriate contractual or legal safeguards.'],
      ['p', 'AI gateway: when your organisation is assigned an AI provider by an administrator, the gateway sends only the minimum context needed for a single response to that provider using server-side credentials. It does not write message bodies to its logs or store full conversations, and the assignment is visible in your portal before you use it.'],
    ],
  },
  {
    id: 'security', title: 'Security & Responsible Disclosure', summary: 'How we protect the cloud layer and how to report a vulnerability safely.',
    blocks: [
      ['p', 'Scoutdesk uses layered controls: TLS for data in transit, hashed passwords, short-lived access tokens with rotating refresh credentials, rate-limited password-only administrator sign-in with role-based permissions, audit logs, row-locked activation checks for device limits, and provider secrets encrypted at rest and never returned by the API.'],
      ['p', 'No system is perfectly secure. If you believe you have found a vulnerability, contact us through the contact form with the topic “Security report”. Include enough detail to reproduce the issue and avoid accessing, changing or sharing data that is not yours. We will acknowledge your report, keep you updated and agree on disclosure timing before you publish anything. Do not run denial-of-service tests, spam campaigns, social engineering against our team or automated scans that degrade the service.'],
    ],
  },
  {
    id: 'cookies', title: 'Cookies & Browser Storage', summary: 'The Scoutdesk website keeps browser storage to a minimum.',
    blocks: [
      ['p', 'The public website does not use advertising trackers or third-party analytics cookies. The customer portal and Super Admin console keep your short-lived access and refresh tokens in per-tab browser session storage, which is cleared when the tab is closed. Our infrastructure providers may process standard server logs (IP address, user agent, request time) for security, rate limiting and troubleshooting.'],
    ],
  },
  {
    id: 'contact-legal', title: 'Contact & Changes', summary: 'How to reach us and how updates to these policies are handled.',
    blocks: [
      ['p', 'Questions about these policies, privacy requests or refunds can be sent through our contact page. For privacy and security matters, choose the matching topic so your message reaches the right person promptly.'],
      ['p', 'We may update these policies as the Services evolve. We will change the effective date on this page and, for material changes that affect your rights or paid features, give reasonable notice by email or in the customer portal before the change takes effect. If any part of these policies is found unenforceable, the remaining parts continue to apply.'],
    ],
  },
];
