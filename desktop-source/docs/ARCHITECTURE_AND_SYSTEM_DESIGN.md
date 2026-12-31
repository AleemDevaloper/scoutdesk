# Scoutdesk Architecture and System Design

**Review date:** 2026-12-31

## 1. Product purpose

Scoutdesk helps a small sales or support team organize leads, manage WhatsApp conversations, prepare first-contact campaigns, answer customer questions with AI, and hand conversations to a person. The desktop workspace is local-first: customer CRM and conversation records are stored in the Windows user's local application data. The SaaS service provides organization identity, licensing, device leases, customer/admin portals, and optional centralized AI routing and usage controls.

## 2. System context

```mermaid
flowchart LR
  Person[Sales or support user] --> Desktop[Electron desktop app]
  Desktop --> UI[React workspace UI]
  UI --> Worker[Local Node worker]
  Worker --> SQLite[(Organization-scoped SQLite)]
  Worker --> WA[WhatsApp Web in controlled browser]
  Desktop --> License[Laravel licensing API]
  Portal[React/Vite website and customer portal] --> SaaS[Laravel SaaS API]
  Admin[React/Vite Super Admin console] --> SaaS
  Worker -->|signed, bounded AI request| Gateway[Laravel AI gateway]
  Gateway --> Providers[Configured model providers]
  SaaS --> SQL[(SaaS relational database)]
```

The React/Vite site is a separate process from the Laravel API. The public website and its `/portal` and `/superadmin` routes are in `Website/`. The old `web/` directory may remain as legacy desktop worker/backend source and must not be mistaken for the current public web frontend.

## 3. Runtime components

### Desktop shell

- Electron main process: `desktop/main.cjs`.
- Activation window and form: `desktop/activation.html` with `desktop/activation-preload.cjs`.
- Workspace window loads the bundled React app from `public/` and hosts the local Node worker.
- License service validates account/key activation, signed leases, device binding, offline grace, revocation, expiry, and renewal.
- License loss shuts down the worker and closes the full-access workspace window. Local data remains on the PC.

### Local worker and product logic

- `server.js` owns the local HTTP boundary, session, route dispatch, feature policy, and sanitized state API.
- `src/` contains the desktop React views and styling, including dashboard, settings, conversations, users/access, inbox, and activation-related workspace status.
- `web-agent.js`, `inbox-watch.js`, `prospect.js`, `chat-reader.js`, `reconciliation.js`, `visual-planner.js`, and conversation policies coordinate WhatsApp observation and UI actions.
- SQLite persists leads, activity, message history, AI usage, settings, training content, attempts, opt-outs, and campaign state. Organization profiles use separate local database files.
- Outgoing actions are guarded by recipient identity, local permissions/consent evidence, the latest visible conversation state, and send-result reconciliation.

### Website and SaaS service

- `Website/` uses React 19, React Router, and Vite. `Website/src/main.jsx` routes marketing pages, `/download`, `/portal`, and `/superadmin`.
- `Website/components/portal/` contains customer organization, team, subscription, licence, device, billing, usage, support, and security views. The customer Downloads tab was removed; the public `/download` page remains.
- `Website/components/admin/` contains Super Admin customer, organization, device, license, release, API assignment, and service controls.
- `saas/` is the Laravel API, data models, policies, licensing services, and tests. `saas/routes/api.php` declares public, customer, and admin endpoints.
- Laravel authorizes protected changes on the server. Hiding a control in React is not treated as an authorization boundary.

## 4. Authentication and licensing flows

### Customer account and device activation

1. Super Admin creates a customer organization and its first owner account in Commercial > Customers.
2. Customer receives the email/password set by the administrator. Customer portal does not self-provision a login.
3. Desktop activation asks for email, password, and one organization licence key on one screen.
4. Licensing API authenticates the customer, validates the key and organization, enforces device capacity, and registers the desktop device public key.
5. The app stores its device private key with Windows DPAPI and caches the signed lease locally.
6. On activation, the local workspace owner session is provisioned automatically. A second username/password workspace screen is not part of the normal full-license path.
7. The desktop periodically validates the signed lease. Expiry/revocation pauses work, signs out restricted work, and returns to activation. Renewal can restore the licensed session.

### Authority boundaries

- Customer account and server-side organization permissions: Laravel.
- Desktop device private key: Windows DPAPI on the activated PC.
- Customer lead and message content: local organization-scoped SQLite.
- AI provider credentials: governed by the selected mode; centrally assigned provider keys are kept server-side, while user-provided OpenRouter configuration is a local desktop setting where supported.
- Client UI state: never authoritative for license, role, device, or mutation permission.

## 5. WhatsApp and AI processing

### Outgoing campaign

1. User selects eligible leads and previews a message.
2. Worker checks consent evidence, lead status, recipient number, prior attempts, and daily first-contact limits.
3. WhatsApp Web is opened through the controlled browser and the visible chat identity/history is checked.
4. When the header contains a saved name instead of a phone, the worker opens the visible Contact info panel and verifies the full international number.
5. The worker types and sends only after the chat, latest messages, and composer remain stable.
6. A visible outgoing bubble is logged as message-visible. Failed or ambiguous confirmation is marked as an attempt for review; it is not silently retried.
7. Confirmed first contacts update lead stage to Contacted. Provider acceptance or message visibility is not equivalent to verified customer delivery.

### Incoming reply

1. Inbox watcher scans visible chat-list rows and the active conversation.
2. It resolves a conversation from visible identifiers and message IDs. It should not create a customer record from a nameless/unverified list row.
3. Verified incoming messages are written to the local conversation log before AI generation. This preserves the customer turn even if the model fails or sending is paused.
4. AI context uses the recent thread, business details, approved training material, customer memory, and optional screenshot/voice evidence when configured.
5. Policy checks can hand the conversation to a human for opt-out, high-risk, unclear, or sales-ready content.
6. Before sending, the worker rechecks the latest inbound message and current chat identity. A durable attempt record and visible-message reconciliation prevent duplicate replies.

### Screenshots, voice, and cursor

- Screenshot capture and model vision are separately configurable. When enabled, screenshots are evidence to complement DOM-based chat/message state, not a replacement for recipient verification.
- Voice transcription is opt-in and depends on accessible media and a provider/model that accepts the relevant audio input.
- Cursor movement is a visual progress signal around automation actions; it does not prove that a message was sent.

## 6. Important data entities

### Desktop/local data

- Organization profile, leads, contacts, stages, consent evidence, tags, and assignments.
- Conversation threads and message rows with incoming/outgoing direction and stable observed IDs where WhatsApp exposes them.
- Campaign attempts, visible sends, reply attempts, follow-up schedules, opt-outs, human holds, and activity history.
- AI settings, business knowledge, approved training documents, customer memory, local token usage, and backup metadata.

### SaaS data

- Users, organizations, memberships and roles.
- Plans, subscriptions, licenses, device registrations, leases, and device status.
- Customer users provisioned by Super Admin, invoices/payments, support, release records, API assignments, and audit events.

## 7. API and process boundaries

- React website to Laravel: HTTPS JSON API under versioned routes; bearer/session behavior follows the endpoint class.
- Electron main process to local worker: loopback/local IPC and controlled environment, not an internet-facing worker endpoint.
- Local worker to AI gateway: bounded device-authenticated requests. The gateway applies organization/model/token policy before provider calls.
- Local worker to WhatsApp: browser UI and visible DOM only. Product logic must not assume private WhatsApp internal stores are stable.
- Super Admin actions: protected Laravel API routes with role and policy enforcement; create/edit/delete operations should produce audit records.

## 8. Failure handling and safety rules

- Expired license means no background automation; local records stay preserved.
- Invalid, conflicting, or unverifiable contact identity means no send.
- Uncertain send acknowledgement means review/reconcile before retry.
- Model timeout or invalid response means retain inbound customer text and report the AI failure; never pretend the reply was sent.
- An unexpected WhatsApp dialog pauses the queue until review. Recognized unavailable-number prompts can be handled only under explicit reviewed behavior.
- Opt-out and handover decisions suppress additional automation for that conversation as specified by policy.
- Database backups are local and should be encrypted; restoring a backup can omit newer send/opt-out history, so messaging must remain paused until reconciled.

## 9. Build and deploy

- Desktop build entry: `desktop/build.ps1`.
- Current website build: `npm.cmd run build` from `Website/`.
- Current Laravel API: `saas/`, with environment configured independently from the frontend.
- Local dev URLs observed during review: Vite site `http://127.0.0.1:3000`, Laravel API `http://127.0.0.1:9000`.
- Installer output: `Scoutdesk-Setup-x64.exe` and versioned `Scoutdesk-1.0-Setup.exe`.
- Builds without an Authenticode certificate are unsigned test builds. A public updater must use approved signed release metadata and matching checksums.

## 10. Architecture constraints and open risks

- WhatsApp Web layouts, labels, virtualization, and session behavior change independently of Scoutdesk. Keep identity and send validation fail-closed and test changes against supported layouts.
- Screenshot or AI model understanding can be incomplete or wrong. Do not let model interpretation replace deterministic phone/message checks.
- License activation correctness depends on matching API and desktop device-key formats, the server's active-device view, and the local DPAPI key surviving upgrades.
- A portal showing Active is not proof that the desktop's saved device key matches the registered key; check server lease identity and local persisted device key together.
- Installer size includes Electron, Node, and an isolated Chromium runtime needed for automation. Removing any runtime requires a replacement browser/runtime design and regression checks; compression alone cannot remove their footprint.
- Keep development environment credentials and local `.env` data out of GitHub and release artifacts.
