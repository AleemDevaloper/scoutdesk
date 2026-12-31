# Scoutdesk Project Status and Roadmap

**Review date:** 2026-12-31  
**Product build:** Scoutdesk Desktop 1.0 (package version 1.0.0)  
**Scope:** Windows Electron desktop workspace, React/Vite public site and customer portal, Laravel SaaS API, and Super Admin.

## Executive status

Scoutdesk is a local-first WhatsApp sales workspace with an Electron shell, a Node worker, a local SQLite database, a React desktop UI, a React/Vite website, and a Laravel licensing and SaaS backend. Source includes campaign automation, inbound AI replies, customer conversations, local training and memory, organization licensing, device management, and public/customer/admin web areas.

This status describes the checked source tree and local development services. It does not certify a signed production release or dependable delivery against every live WhatsApp account, model, network, or browser layout. WhatsApp Web is a third-party changing interface; successful UI observation and a visible outgoing bubble are distinct from provider-confirmed delivery.

## Requested additions and removals reviewed

| Area | Requested behavior | Current source state |
| --- | --- | --- |
| Desktop activation | One activation screen with email, password, and one organization licence key | Implemented in `desktop/activation.html` and `desktop/main.cjs`; activated workspaces create the local owner session automatically. |
| Desktop expiry | Expired/revoked access stops background work, signs out the workspace, and requires activation | Implemented through license-change handling in `desktop/main.cjs`; worker is shut down and workspace window is destroyed when full access ends. |
| Licence countdown | Show remaining licence time in desktop chrome | Implemented in `src/main.jsx`. |
| Customer portal | Remove customer Downloads navigation | Downloads is not part of the current portal navigation. License help now points to the public React download page. |
| Public download | Retain a public Windows installer route | Implemented at `/download` in the React/Vite site. |
| Super Admin customers | Add an organization with its first owner account, then manage customer accounts | Implemented in `Website/components/admin/CustomersTab.jsx` and the Laravel admin API. Add-customer control is restricted to Super Admin. |
| Super Admin users | Create, edit, and delete customer users | UI and API routes exist; server-side permissions remain authoritative. |
| Super Admin devices | Delete a device record | UI/API route exists at the admin device delete endpoint. |
| AI and inbox | Capture incoming customer turns, save them to local conversations, and make one contextual reply attempt | Implemented in the local worker and `inbox-watch.js`; targeted tests cover persistence, duplicate protection, screenshot context, voice notes, and replies. |
| Sales pipeline | Reflect real local lead stage changes | Overview derives counts from local lead stages; confirmed visible openings progress to Contacted. Unconfirmed sends remain review items. |
| Website technology | Use React rather than Next.js | Active website source and current dev server use React Router + Vite. The desktop installer script has been updated to build this site. |

## Changes made during this review

1. Fixed a shadowed attempt-tracking map in the AI inbox watcher that could fail at runtime when checking duplicate reply attempts.
2. Made inbox row selection tolerate test and adapter locators that do not implement `boundingBox()`.
3. Fixed the desktop managed-license startup handoff: the newly issued session cookie cannot be read from the same incoming request, so the worker now uses the licensed owner object immediately. Cold startup with an expired licence stays signed out until renewal.
4. Updated chat-name-only verification to verify the phone from WhatsApp's visible Contact info panel before sending.
5. Made unexpected-dialog review state appear without waiting on a screenshot capture that may be blocked by a modal.
6. Prevented unread-row enumeration from creating a customer/lead record before the selected conversation identity has been verified.
7. Removed stale portal copy/button references to the retired Downloads tab and corrected the public portal documentation list.
8. Updated the installer build pipeline to build `Website` with Vite and sync installer release metadata into `Website/lib/release.js`, instead of building the legacy Next.js `web` directory.

## Verification completed

- Website: `npm.cmd run build` in `Website` succeeds with Vite.
- Laravel SaaS backend: PHPUnit passed **78 tests and 1,698 assertions**.
- Desktop activation/updater/error handling: **22 tests passed**.
- Focused desktop AI regressions: inbox watcher, chat opening, reply recovery, voice note, screenshot handling, and campaign send paths passed in targeted runs.
- Customer provisioning, device deletion routes, permission checks, and portal navigation were inspected in the React/Laravel source.
- React/Vite site and Laravel API were observed responding locally during the review.

The last full root run before the final fixes reported **96/102 passing**. Each of those six failures was then rerun in focused checks and passed after correcting the fixture or code: local-first license restart, both new-contact variants, the login email selectors, both WhatsApp dialog-review cases, and the 12-turn independent inbox. The full 102-case command was not rerun after those fixes, so the aggregate result should be treated as targeted validation rather than a new complete-suite pass.

## Work remaining

### Must do before a public production release

- Complete a Windows end-to-end pass using a test organization, consenting WhatsApp account, and a supported provider/model. Confirm incoming message capture, number identity, AI response, visible send, local conversation record, and human handoff.
- Re-run the complete root suite after the latest changes and resolve remaining failures without weakening recipient verification, opt-in, or uncertain-send protections.
- Obtain a code-signing certificate, sign the desktop executable and installer, and configure a signed release manifest before public distribution.
- Publish the installer as an approved release in Super Admin so the public download endpoint serves the signed build and matching checksum.
- Audit production `.env` values, secrets, CORS/origin allowlists, rate limits, mail delivery, payment callbacks, TLS, database backups, and deployment health checks on the actual hosted environment.
- Confirm account/device lifecycle behavior against the deployed Laravel service, including stale device revocation, renewal, device replacement, and lease refresh.

### Product and reliability backlog

- Add automated UI coverage for Super Admin create/edit/delete customer flows and customer portal access/role boundaries.
- Add a visual regression pass for activation, login, dashboard, settings, pipeline, inbox, and responsive layouts at common Windows scaling settings.
- Measure cold launch, memory, installer size, and WhatsApp DOM scan latency on representative Windows hardware.
- Improve inbox observability with structured reason codes for skipped rows, identity failures, model failures, draft collisions, and send confirmation timeouts.
- Keep user-facing pipeline labels explicit: queued, attempted, visible in chat, and delivery confirmed are different states.
- Review stale customer-facing help text and marketing claims whenever licensing, activation, downloads, or automation behavior changes.

## Release artifact

The current Windows setup is a local unsigned test build. Its exact path, SHA-256, size, and signing state are recorded in `Scoutdesk-Setup-x64.release.json` and `SHA256.txt` after a successful build. Do not describe an unsigned local package as a signed or production-approved release.

## How to update this document

Update the date, build version, verification counts, remaining work, and artifact checksum whenever a release candidate changes. Distinguish source-level behavior from features verified with a real Windows install and authenticated external services.
