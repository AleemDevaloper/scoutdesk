# Scoutdesk web portal and website

Separate Next.js 16 / React 19 frontend for the public website, customer portal and Super Admin console. It calls the Laravel SaaS API (a separate backend service, not part of this repository) through `/api/v1`; it never connects to the desktop worker or local customer database.

## Routes

- 14 public pages: `/`, `/features`, `/whatsapp-automation`, `/ai-sales-agents`, `/solutions`, `/pricing`, `/download`, `/docs`, `/resources`, `/security`, `/about`, `/contact`, `/demo`, `/legal` (marketing layout with shared header/footer).
- `/portal` — customer registration, email verification notice, login, account overview, plan & demo trial request, licences & devices, team, account and sign-out. A signed-in Super Admin is forwarded to `/superadmin` (no visible admin link is rendered anywhere).
- `/superadmin` — reachable only by typing the URL. Password-only admin login (no TOTP step), then the console with tabs for overview, licences, customers, plans & prices, trials, subscriptions, API vault, team & roles, settings, messages and audit logs (each gated by backend permissions).
- `/downloads/windows` — route handler that streams `Scoutdesk-1.0-Setup.exe` with HTTP Range support after verifying its exact size against `lib/release.js`. It looks for the installer in `SCOUT_INSTALLER_DIR` or the folder one level above this app; it is never copied into `public/`.

The product version is **1.0** across the website, installer and desktop UI (semver `1.0.0` where tooling requires it). The site makes no unverified claims: checkout returns `503 payments_unavailable` when no payment provider is configured, the installer is unsigned until a certificate is supplied, and pending launch items are labelled on the Security page.

## Design system

Ink & Aurora marketing theme layered over the base light theme in indigo/navy/aqua, with self-hosted fonts (Manrope, DM Sans, Instrument Serif in `public/fonts/`, no external font requests). Marketing redesign lives in `app/styles/redesign.css`, scoped under `.site-shell`, imported last in `app/layout.jsx`. Portal and admin styles are isolated. Layouts are verified at 320px, 390px, 768px, 1024px and 1440px with no horizontal overflow.

## Run locally

Run these commands from this folder (the app root):

```powershell
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Set `NEXT_PUBLIC_SCOUTDESK_API` in `.env.local` to the Laravel `/api/v1` base URL (for example `http://127.0.0.1:4901/api/v1`; `.env.example` shows the default port 9000). It is inlined at build time, so set it before `npm run build` on your host. The backend must list this site's origin in `SCOUT_CORS_ALLOWED_ORIGINS`.

Production build and start:

```powershell
npm.cmd run build
npm.cmd run start
```
