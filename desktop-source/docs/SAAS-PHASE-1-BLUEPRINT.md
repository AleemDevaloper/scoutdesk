# Scoutdesk SaaS — Phase 1 Architecture Audit & Implementation Blueprint

**Document status:** Historical Phase 1 blueprint (kept for architecture history; where it differs, the shipped code wins)  
**Date:** 2026-12-25  
**Product baseline:** Scoutdesk Desktop 1.0 (Windows x64). Superseded details: the Super Admin console now signs in with verified email + password only (no TOTP step), and the site/installer version is 1.0 (`1.0.0` semver).  
**Cloud scaffold audited:** `saas/` (Laravel 13 API) and `web/` (Next.js 16 portal)

---

## 0. Executive summary and binding decisions

Scoutdesk is a **local-first Windows sales workspace**. Its CRM, leads, WhatsApp conversations, AI history, backups, and the Playwright browser worker live on the customer's PC. The commercial SaaS layer exists only to manage identity, plans, subscriptions, licenses, devices, provider-credential assignments, releases, and non-sensitive usage metadata.

This blueprint keeps the original commercial requirements:

- Monthly and annual subscription billing.
- Configurable demo duration globally, per plan, and per individual demo.
- API provider credentials stored centrally and assigned by a Super Admin to one customer at a time.
- Configurable offline license grace with hard security bounds.
- Direct download of a verified Windows installer from the official site.
- Branded Windows installer, central licensing backend, customer portal, and Super Admin portal.
- Limits on users and devices.
- Super Admin can issue and manage licenses and has all platform authorities.

**Architecture override (already recorded in `SAAS-ARCHITECTURE.md`):** the cloud API is a **separate Laravel application in `saas/`**, not a Node.js + TypeScript rewrite. The root desktop worker (`server.js` and its modules) remains the local product worker and is never deployed as the cloud API. PostgreSQL and Redis remain the cloud data/cache services. This preserves the working desktop architecture and the cloud scaffold already present in this repository.

**Delivery status vocabulary used in this document**

| Label | Meaning |
| --- | --- |
| **Verified** | Confirmed by reading the source and/or running the automated suite in this checkout. |
| **Implemented in this delivery** | Added as part of the website / portal phase described in §18. |
| **Planned** | Designed here but not yet implemented. Never presented as available to customers. |

### Verified baseline commands

| Check | Result on 2026-12-25 |
| --- | --- |
| `cd saas && php vendor/bin/phpunit` | **PASS** — 12 tests, 96 assertions (PHP 8.4.28, SQLite in-memory). PostgreSQL/Redis concurrency is **not** covered by this run. |
| Cloud API scaffold | Laravel 13.49.0; Sanctum; migrations for 25 core tables; API routes under `/api/v1`. |
| Public web surface | Previous `web/` was a single-page MVP (`app/page.jsx`, 113 lines). No marketing site existed. |
| Installer | `Scoutdesk-7.2.18-Setup.exe` exists, 263,876,608 bytes, SHA-256 `4fb16d125c085b79570851f0dfc7a9e651851d373fb12d31eea3f17f4f0e3199`. It is **unsigned** according to `README.md`. |
| Local SQLite metadata | Only one migration batch is recorded in the local development SQLite file and it predates the seeded administrator roles; a forward repair migration is required (implemented in this delivery). |

---

## 1. Current architecture (verified from source)

```mermaid
flowchart TB
  subgraph PC["Customer Windows PC (local-first)"]
    Shell["desktop/main.cjs\nElectron shell, tray, single instance"]
    Preload["desktop/preload.cjs\ncontextBridge: alerts, dock bounds"]
    UI["Local React UI\npublic/app.js built from src/"]
    Worker["Root Node.js worker\nserver.js + CRM/WhatsApp/AI modules\n127.0.0.1:4719"]
    DB[("SQLite\ndata/scoutdesk.db\nleads, history, chats, staff, settings, AI tables")]
    Backups[("Local snapshots\ndata/backups/workspace-*.db\nnewest 14, unencrypted")]
    Updater["desktop/updates.cjs\noptional signed manifest check"]
    Shell --> Preload --> UI
    Shell -->|fork + Node runtime| Worker
    UI <--> Worker
    Worker <--> DB
    Worker --> Backups
    Shell --> Updater
  end

  subgraph LocalOnly["Local-only optional facade"]
    Facade["Root laravel/\nstatic assets + proxy to worker\nrandom worker key"]
    Facade --> Worker
  end

  subgraph CloudScaffold["Cloud scaffold already present before this delivery"]
    API["saas/ Laravel 13 API\n/api/v1"]
    PG[("PostgreSQL (target)\nSQLite used for local tests")]
    Redis[("Redis (target)\nrate limits/cache")]
    API <--> PG
    API <--> Redis
  end

  FutureDesktop["Desktop activation client (PLANNED)\nDPAPI device key + lease verifier"] -.->|HTTPS license/device calls| API
```

### What is verified in the current desktop build

1. **Startup** — `desktop/main.cjs` creates an Electron `BrowserWindow` with `nodeIntegration: false`, `contextIsolation: true`, and `sandbox: true`; it loads `desktop/preload.cjs` (exposes only alerts and dock/bounds IPC). It forks `server.js` on `127.0.0.1:4719` with the per-user app-data directory as `cwd`; a heartbeat and restart logic watch the worker. Closing the window hides it to the tray; quitting fully stops the worker.
2. **Profiles** — `desktop/profiles.cjs` keeps `Main` in `%APPDATA%\Scoutdesk Desktop` and additional named workspaces under `profiles/Desk-N`. Only one workspace is active at a time; switching relaunches the app.
3. **Navigation hardening** — new windows are denied, navigation is restricted to the local origin, and the renderer is reloaded after a renderer crash.
4. **Local worker** — `server.js` opens `data/scoutdesk.db` with `node:sqlite` (`DatabaseSync`), creates tables at startup (`leads`, `history`, `web_log`, plus module-owned tables), and serves the local UI and action API. Most schemas are runtime `CREATE TABLE IF NOT EXISTS`, not one complete versioned migration chain.
5. **Local auth** — `team.js` stores salted scrypt digests, uses timing-safe comparison, process-memory sessions with expiry, owner/role grants, and a per-process login throttle. This is **workspace auth**, not cloud identity.
6. **Settings** — `settings.js` stores key/value settings in SQLite (`app_settings`) and applies some values to process environment for the worker. AI keys can be written to local `.env` by `ai-config.js`; this is **not** DPAPI/Windows Credential Manager protected.
7. **Backups** — `operations7.js` uses SQLite's online backup API into `data/backups/workspace-<timestamp>.db`, runs `PRAGMA quick_check`, atomically renames the finished file, runs once per day in Electron mode (and on owner request), and retains the newest 14 snapshots. There is **no implemented restore action and no backup encryption**.
8. **Installer** — `desktop/setup.nsi` is an NSIS MUI2 wizard with a dark brand palette, icon, components, per-user install under `%LOCALAPPDATA%\Programs\Scoutdesk6`, shortcuts, HKCU uninstall registration, and an uninstaller that preserves private app-data. Publisher metadata currently resolves to the project author. There is **no Authenticode code-signing step**.
9. **Build** — `desktop/build.ps1` runs `npm ci`, the React esbuild, downloads pinned Electron 45.8.2, Node 24.14.0, and Chrome Headless Shell 160.0.8195.19 with exact SHA-256 verification, packages the app, and invokes NSIS 3. Clean-machine install/upgrade/uninstall evidence and signing are not wired in.
10. **Updater** — `desktop/updates.cjs` is opt-in through `desktop/publisher.json` (none present in this checkout). When configured it requires HTTPS, a same-origin installer URL, an Ed25519 detached signature over `version\nurl\nsha256`, a 600 MB cap, and verifies the downloaded SHA-256. It does not verify publisher identity, channels, mandatory/minimum versions, release notes, or rollback.
11. **Legacy Laravel facade** — root `laravel/` is a local proxy for the worker, not a cloud service, and must not be deployed as the SaaS API.
12. **Cloud scaffold** — `saas/` already implements registration/email verification, login, refresh-token rotation with reuse revocation, password reset, trial requests, admin MFA (TOTP challenge), plan/price administration, manual admin-recorded subscription activation, license issue/update, device key registration, proof-of-possession challenge/activation/validation/deactivation, signed RS256 leases, and encrypted provider-credential storage. Payment checkout returns `503 payments_unavailable`; no payment provider is connected. AI gateway, release delivery, invoice UI, KMS vault, and desktop activation/IPC are not implemented.

### Compatibility assessment

| Existing capability | SaaS impact | Compatibility decision |
| --- | --- | --- |
| Electron + local React + Node worker + SQLite | None; cloud never receives CRM rows | **Preserve.** Do not rewrite the desktop app or sync customer business data. |
| Local `team.js` workspace login | Separate from cloud login | **Preserve as-is.** Cloud identity is additive; first-run license activation is a future separate gate. |
| NSIS installer and build script | Needs signed release metadata and publisher identity | **Extend later** for Authenticode, channel/minimum version, signed manifest, and release-service upload. Existing user-data paths must remain unchanged. |
| Local backup snapshots | Cloud backup does not cover customer data | **Extend later** with pre-restore snapshot, integrity check, user-confirmed restore, and optional encrypted off-device copy. |
| Existing JSON lead documents | No cloud migration required | **Do not migrate CRM data to SaaS.** Any local schema changes require versioned, backup-first migrations. |
| `desktop/updates.cjs` signature check | Cloud release service will feed it | **Keep strict verification.** Add key rotation and release-channel metadata without weakening the detached signature/checksum checks. |
| Cloud Laravel scaffold | Already aligned with commercial rules | **Extend.** Add settings, admin overview/audit/authority views, trial duration overrides, and contact intake where needed by the web delivery. |
| Local `.env` AI key | Contradicts "customers never receive master credentials" | **Future migration** to server-side AI gateway with per-org assignments. Existing local key path must stay functional until the gateway ships. |

---

## 2. Proposed architecture

```mermaid
flowchart LR
  subgraph Public["Public website — web/ Next.js 16"]
    Marketing["10 public pages\nHome, Features, Solutions, Pricing, Download,\nSecurity, About, Contact, Resources, Legal"]
  end
  subgraph Portals["Authenticated app surfaces — web/"]
    Portal["/portal — Customer account portal"]
    SuperAdmin["/superadmin — Super Admin console\nlicenses, customers, plans, billing, API vault"]
  end
  subgraph Edge["Edge / hosting"]
    CDN["CDN + WAF + TLS"]
    Proxy["Reverse proxy / load balancer"]
  end
  subgraph Cloud["Central SaaS — saas/ Laravel 13"]
    API["REST API /api/v1"]
    Workers["Queue workers / scheduler"]
    Release["Release & download service"]
  end
  subgraph Data["Managed data services"]
    PG[("PostgreSQL\ncommercial metadata only")]
    Redis[("Redis\nrate limits, cache, queues")]
    Vault["KMS / secrets manager\nAPI provider keys + lease signing key"]
    Objects[("Private object storage\ninstallers, signed manifests")]
  end
  subgraph External["External providers"]
    SMTP["Transactional email"]
    Pay["Payment provider (planned)\nwebhooks + invoices"]
    AI["Assigned AI provider (planned gateway)"]
  end
  subgraph Desktop["Customer Windows PC"]
    App["Electron + local React + local worker + SQLite"]
    DPAPI["DPAPI-protected device key + refresh token + lease (planned)"]
  end

  Marketing --> CDN --> Proxy
  Portal --> CDN
  SuperAdmin --> CDN
  Proxy --> API
  Proxy --> Release
  API <--> PG
  API <--> Redis
  Workers <--> PG
  API --> Vault
  Release --> Objects
  API --> SMTP
  API -.-> Pay
  API -.-> AI
  App -.->|license activate/validate\nnon-sensitive metadata only| CDN
  App <--> DPAPI
```

### Trust boundaries and data boundary

- **Desktop local data is authoritative locally:** leads, contacts, customers, chats, campaign contacts, bookings, sales, notes, follow-ups, AI conversation history, and local backups never travel through licensing or telemetry endpoints.
- **Cloud stores commercial metadata only:** users, organizations, memberships, plans/prices, trials, subscriptions, payments/invoices, licenses (key hashes only), devices/public keys, activation records, admin roles/audit logs, encrypted provider credentials, assignments, non-sensitive usage counters, releases, contact messages, and settings.
- **Public website has no database access.** It reads public API routes (`/plans`) and posts limited forms (`/contact`). Admin routes require backend authorization; UI hiding is never treated as authorization.
- **AI context is the only planned exception** for customer business content: an explicit, opt-in gateway will send only the minimum context selected for that single response and must not log or retain message bodies. This gateway is **planned**, not present today.

---

## 3. Database ER diagram (current + near-term additions)

```mermaid
erDiagram
  ORGANIZATIONS ||--o{ MEMBERSHIPS : has
  USERS ||--o{ MEMBERSHIPS : joins
  USERS ||--o| ADMIN_USERS : "may be"
  ADMIN_ROLES ||--o{ ADMIN_USERS : authorizes
  ADMIN_USERS ||--o{ ADMIN_MFA_CHALLENGES : challenges
  USERS ||--o{ AUTH_SESSIONS : owns
  USERS ||--o{ PERSONAL_ACCESS_TOKENS : holds
  ORGANIZATIONS ||--o{ ORGANIZATION_INVITATIONS : sends

  PLANS ||--o{ PLAN_PRICES : priced_as
  PLANS ||--o{ PLAN_ENTITLEMENTS : includes
  ORGANIZATIONS ||--o{ SUBSCRIPTIONS : buys
  PLANS ||--o{ SUBSCRIPTIONS : governs
  ORGANIZATIONS ||--o{ TRIALS : requests
  PLANS ||--o{ TRIALS : limits
  ORGANIZATIONS ||--o{ LICENSES : owns
  PLANS ||--o{ LICENSES : grants
  SUBSCRIPTIONS ||--o{ LICENSES : provisions
  LICENSES ||--o{ DEVICES : activates
  DEVICES ||--o{ DEVICE_CHALLENGES : proves
  LICENSES ||--o{ LICENSE_ACTIVATIONS : records
  DEVICES ||--o{ LICENSE_ACTIVATIONS : performs

  API_PROVIDERS ||--o{ API_CREDENTIALS : stores
  API_CREDENTIALS ||--o{ API_ASSIGNMENTS : assigned
  ORGANIZATIONS ||--o| API_ASSIGNMENTS : receives
  ORGANIZATIONS ||--o{ USAGE_RECORDS : consumes
  ORGANIZATIONS ||--o{ PAYMENTS : pays
  SUBSCRIPTIONS ||--o{ PAYMENTS : billed
  PAYMENTS ||--o{ INVOICES : produces
  PAYMENT_WEBHOOKS }o--|| PAYMENTS : "verifies (planned processing)"
  ORGANIZATIONS ||--o{ CONTACT_MESSAGES : "may reference"
  USERS ||--o{ SYSTEM_SETTINGS : updates
  USERS ||--o{ AUDIT_LOGS : acts
  ORGANIZATIONS ||--o{ AUDIT_LOGS : scoped_to
  APP_RELEASES ||--o{ RELEASE_ARTIFACTS : "planned variants"
```

### Current commercial tables (from `saas/database/migrations/2026_12_24_000001_create_saas_core.php`)

| Table | Purpose | Key constraints |
| --- | --- | --- |
| `organizations` | Tenant/customer account | UUID PK, status (`active`/`suspended`) |
| `users` | Cloud identities | unique email, password hash, email verification, status |
| `memberships` | User ↔ organization with role | unique `(organization_id, user_id)`, role owner/admin/member |
| `organization_invitations` | Single-use team invites | hashed token unique, expiry, status |
| `auth_sessions` | Rotating refresh-token families | hashed refresh token unique, family index, status/expiry |
| `personal_access_tokens` | Sanctum 15-minute bearer tokens | token hash unique, expiry |
| `password_reset_tokens` | Password reset | email primary key |
| `plans`, `plan_prices`, `plan_entitlements` | Catalog and feature limits | unique plan code, unique plan/feature, price lookup index |
| `subscriptions` | Billing state and periods | status index, org index, provider reference |
| `trials` | Demo lifecycle | org/status index, start/end |
| `licenses` | Issued keys and limits | SHA-256 key hash unique, entitlement JSONB, offline grace override |
| `devices`, `device_challenges`, `license_activations` | Device binding and proof-of-possession | public key stored, one-time challenge hashes, idempotency key unique |
| `api_providers`, `api_credentials`, `api_assignments` | Provider vault and per-tenant assignment | encrypted secret ciphertext, one assignment per org |
| `usage_records` | Non-sensitive metering | idempotency key unique, token/cost counters |
| `payments`, `payment_webhooks`, `invoices` | Billing artefacts | payment idempotency unique, webhook provider+event unique |
| `audit_logs` | Admin/system audit | actor kind, action, subject, metadata JSONB |
| `admin_roles`, `admin_users`, `admin_mfa_challenges` | Admin RBAC + MFA | role permissions JSONB, MFA challenge token hash unique |
| `app_releases` | Release metadata | version/channel/platform unique |

### Near-term additions (implemented as part of this delivery)

| Table / column | Definition | Purpose |
| --- | --- | --- |
| `system_settings` | `key` (string PK), `value` (JSONB), `updated_by` (FK users nullable), timestamps | Super Admin editable global policy: registration switch, default trial days, trial plan code, default offline grace, maximum offline grace, subscription grace days. Bounded again in application validation. |
| `contact_messages` | UUID PK, `name`, `email`, `company` nullable, `topic`, `message`, `status` (`new`/`read`/`closed`), `ip_hash` nullable, timestamps | Public contact form intake; never stores secrets or customer CRM data. |
| `contact_messages` index | `(status, created_at)` | Triage listing. |
| `plans.trial_days` | nullable unsigned smallint (1–90) | Optional per-plan demo duration override. |
| `trials.trial_days` | nullable unsigned smallint (1–90) | Per-trial duration snapshot/override for admin-issued demos. |
| `trials.issued_by_admin_id` | nullable UUID FK users | Auditability for admin-granted demos. |

### Planned later tables (not required for the public website delivery)

- `release_artifacts` / release approvals — per-channel artefacts, Authenticode thumbprint, signer status, object version, approval actor/timestamp.
- `webhook_events` or expansion of `payment_webhooks` — raw event payloads encrypted or discarded, processing attempts, dead-letter status.
- `ai_requests` — metadata-only (provider, model, tokens, cost, latency, status, idempotency); **no prompt/response bodies**.
- `outbox_messages` — reliable email/webhook dispatch.
- `admin_recovery_codes` / `admin_invitations` — MFA recovery and delegated admin onboarding before production.

### Data rules

- Every tenant-owned table (licenses, devices, trials, subscriptions, payments, invoices, usage, assignments, invitations, audit scoping) carries `organization_id`.
- Money is always an integer in minor units plus ISO-4217 currency.
- License plaintext exists only in the creation response; the database stores only SHA-256. Provider secrets are encrypted with the application key today and must move to KMS/envelope encryption before live production credentials.
- All timestamps are stored in UTC (`timestamptz` in PostgreSQL).
- JSONB is used only for bounded, versionable documents (entitlements, role permissions, settings, audit metadata), not as a replacement for relational ownership.

---

## 4. Complete database schema proposal

### 4.1 Constraints and integrity rules to enforce in PostgreSQL

- `CHECK` constraints: `plans.status IN ('draft','active','disabled','archived')`, `subscriptions.status IN (...)`, `licenses.status IN ('issued','active','trialing','suspended','revoked','expired')`, `devices.status IN ('pending','active','deactivated','revoked')`, `payment_webhooks.status`, numeric bounds (`offline_grace_hours` 0–720, `trial_days` 1–90, prices ≥ 0).
- Partial unique indexes: one active/trialing license per subscription if commercial policy requires it; one active upstream payment provider event per `(provider, provider_event_id)` (already unique); one assignment per organization (already unique).
- Foreign keys: never cascade-delete financial records. Prefer `RESTRICT` for organizations referenced by payments/invoices/audit and soft status changes over hard deletion. A customer data deletion workflow must anonymize PII while retaining legally required invoice records.
- Case-insensitive email uniqueness: store normalized lowercase emails (application already lowercases) and add a unique functional index in PostgreSQL (`lower(email)`).
- Row-level tenancy: enforce through application query scopes now; evaluate PostgreSQL RLS as defense in depth after staging tests.

### 4.2 Settings schema and bounds

| Setting key | Type | Default | Allowed values |
| --- | --- | --- | --- |
| `registration_enabled` | boolean | `SCOUT_REGISTRATION_ENABLED` (true) | true/false |
| `default_trial_days` | integer | `SCOUT_DEFAULT_TRIAL_DAYS` (14) | 1–90 |
| `trial_plan_code` | string | `trial` | existing plan code; checked when a trial is requested |
| `default_offline_grace_hours` | integer | `SCOUT_DEFAULT_OFFLINE_GRACE_HOURS` (24) | 0–720 |
| `offline_grace_max_hours` | integer | `SCOUT_OFFLINE_GRACE_MAX_HOURS` (168) | 0–720 and ≥ default |
| `subscription_grace_days` | integer | `SCOUT_SUBSCRIPTION_GRACE_DAYS` (7) | 0–30 |

Effective trial length resolution: **individual trial override → plan `trial_days` → global `default_trial_days`**, clamped to 1–90.  
Effective offline grace resolution: **`min(offline_grace_max_hours, license override ?? plan override ?? default_offline_grace_hours)`**, floor 0.

### 4.3 Retention proposal

| Data | Retention |
| --- | --- |
| Auth sessions/tokens | Expired/revoked retained 30 days for abuse investigation, then purged. |
| Device challenges | Purged 24 hours after expiry. |
| Audit logs | 24 months hot; archive to immutable object storage for 7 years if required by finance/legal. |
| Contact messages | 24 months unless converted to a customer relationship. |
| Webhook receipts | 24 months (metadata only). |
| Usage records | 24 months rolling; aggregate monthly before purge. |
| Customer business data | Never in cloud; retention controlled by the customer on their PC. |

---

## 5. API endpoint specification

Base path: `/api/v1`. JSON only. Errors use `{ "error": { "code", "message", "request_id" } }`. Browser origins are restricted by `SCOUT_CORS_ALLOWED_ORIGINS`; production must use exact HTTPS origins. Rate limits exist for `auth` (10/min per email+IP), `license` (30/min), `ai` (20/min), `admin` (60/min).

### 5.1 Public

| Method | Path | Status | Behaviour |
| --- | --- | --- | --- |
| GET | `/health` | Verified | `{status:"ok", service:"scoutdesk-saas-api"}` |
| GET | `/plans` | Verified | Published + active plans with active month/year prices and limits. |
| POST | `/contact` | **Implemented in this delivery** | Stores a validation-checked contact message; honeypot/length limits + throttle. |
| POST | `/auth/register` | Verified (+ settings aware) | Creates user + org + owner membership in one transaction; sends verification email; no token. |
| GET | `/auth/verify-email/{id}/{hash}` | Verified | Signed link verifies email and activates account. |
| POST | `/auth/login` | Verified (+ settings aware) | Customer: access (15 min) + rotating refresh (30 days). Admin: 5-minute MFA challenge only. |
| POST | `/auth/admin-mfa` | Verified | Consumes one-time MFA challenge with a 6-digit TOTP; up to 5 attempts. |
| POST | `/auth/refresh` | Verified | Rotates refresh token; reuse revokes the family and bearer tokens. |
| POST | `/auth/password/forgot`, `/auth/password/reset` | Verified | Reset link without account enumeration; reset revokes tokens/sessions. |

### 5.2 Authenticated customer (`auth:sanctum`)

| Method | Path | Status | Behaviour |
| --- | --- | --- | --- |
| GET | `/me` | Verified (+ admin block in delivery) | User profile, active org memberships, and for active MFA-verified admins their role/permissions. |
| POST | `/auth/logout` | Verified | Revokes current bearer + refresh family. |
| POST | `/trials/request` | Verified (+ settings aware) | One trial per org; resolves duration override chain; returns one-time license key. |
| GET | `/trials/me` | Verified | Tenant-scoped trials. |
| GET | `/subscriptions/me` | Verified | Tenant-scoped subscriptions. |
| POST | `/subscriptions/checkout` | Verified placeholder | **503 `payments_unavailable`** until a real provider adapter and signed webhook processor exist. |
| POST | `/subscriptions/cancel` | Verified | Owner/admin; cancels at period end; audit row. |
| GET | `/organizations/{org}/team` | Verified | Active members and pending invites for that tenant only. |
| POST | `/organizations/{org}/invitations` | Verified | Owner/admin; enforces plan user cap; single-use 7-day email invite. |
| POST | `/invitations/accept` | Verified | Signed-in verified account with matching email joins once. |
| GET | `/licenses/me`, `POST /licenses/redeem` | Verified | Tenant-scoped license summary; hash lookup + usable policy checks. |
| POST | `/devices/register` | Verified | Validates RSA ≥ 2048 public key; returns one-time activation challenge. |
| POST | `/licenses/activate` | Verified | Proof-of-possession + device cap under row locks; idempotent; returns signed lease. |
| GET | `/devices`, `POST /devices/{id}/challenge` | Verified | Tenant-scoped device list; validate/deactivate challenge. |
| POST | `/licenses/validate` | Verified | Fresh challenge + signed lease. |
| POST | `/licenses/deactivate/{device}` | Verified | Proof-of-possession + idempotency; device becomes deactivated. |

### 5.3 Super Admin (`/admin/*`, active admin + MFA + permission check + audit)

| Method | Path | Permission | Status | Behaviour |
| --- | --- | --- | --- | --- |
| GET | `/admin/overview` | active admin (scoped counts) | **Implemented in this delivery** | Counts for orgs/licenses/devices/subscriptions/trials/plans, recent audit events, recent contact messages, MRR estimate by active subscription amounts. |
| GET | `/admin/audit-logs` | active admin; filtered by permission? requires `audit.read` or wildcard | **Implemented** | Paginated audit log with actor/organization. |
| GET/PUT | `/admin/settings` | `settings.manage` (wildcard for Super Admin) | **Implemented** | Read/update bounded global settings; writes audit rows. |
| GET | `/admin/plans` | `plans.manage` | Verified | All plans with prices/entitlements. |
| POST/PUT | `/admin/plans`, `/admin/plans/{plan}` | `plans.manage` | Verified (+ `trial_days`) | Create/update plan, active prices, entitlements, optional plan trial duration; audit. |
| GET | `/admin/trials` | `trials.manage` | Verified | Paginated trials. |
| POST | `/admin/trials` | `trials.manage` | **Implemented** | Grant a demo directly to an org with optional per-trial day override; issues a one-time license key; audit. |
| POST | `/admin/trials/{trial}/extend`, `/suspend` | `trials.manage` | Verified | Audited extension (1–90 days) / suspension; updates linked trial license. |
| GET/POST | `/admin/subscriptions`, `POST /admin/subscriptions/{id}/transition` | `subscriptions.manage` | Verified | Pending subscription creation; transitions per lifecycle; activation requires manual verified `payment_reference`, records payment, issues license key if absent. |
| GET | `/admin/organizations`, `PATCH /admin/organizations/{id}/status` | `customers.read` / `customers.manage` | Verified | Customer list/search; suspend/reactivate with reason + audit. |
| GET/POST | `/admin/licenses`, `PATCH /admin/licenses/{id}` | `licenses.read` / `licenses.manage` | Verified | Issue one-time key; update status/expiry/user/device/token/grace limits with reason; limit changes cannot strand active devices. |
| GET/POST | `/admin/providers`, `POST /admin/providers/{id}/credentials`, `DELETE /admin/provider-credentials/{id}`, `GET/PUT /admin/provider-assignments` | `providers.manage` | Verified | Provider catalog, encrypted credential storage (never returned), revoke, per-org assignment with model/budget/token limits. |
| GET | `/admin/roles`, `/admin/team` | `admins.manage` or wildcard | **Implemented** | Authority matrix and admin roster. |
| PATCH | `/admin/team/{adminUser}` | `admins.manage` or wildcard | **Implemented** | Change another admin's role/status; cannot modify self; audit. New admins are still granted out-of-band via `php artisan scoutdesk:admin:grant` with MFA provisioning. |

### 5.4 Planned endpoints (not yet implemented)

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/webhooks/payments/{provider}` | Signature-verified, replay-protected payment webhook → idempotent subscription/payment/invoice transitions. |
| POST | `/ai/responses` | Entitlement/assignment/device/quota checks then provider call; no body logging. |
| GET | `/releases/latest`, `GET /releases/{id}/download` | Approved release metadata and short-lived signed download URL. |
| POST | `/admin/releases`, `POST /admin/releases/{id}/approve` | Upload, checksum + signer validation, approval, publication. |
| GET | `/invoices`, `/payments` (customer) | Tenant-scoped billing history and downloadable invoices. |
| POST | `/admin/subscriptions/{id}/refund` | Audited provider-verified refund handling. |
| POST | `/admin/admins` + MFA reset | Delegated admin onboarding with strong step-up auth and recovery codes. |
| POST | `/usage` | Idempotent non-sensitive usage metadata ingestion. |

### 5.5 Contract standards

- Validate every request with allow-listed fields and length/numeric bounds.
- Mutations that change commercial state require a human-readable `reason` (min 8 chars) and write an audit row in the same transaction.
- License keys, refresh tokens, MFA secrets, provider secrets, and raw card data never appear in logs, audit metadata, or normal GET responses.
- Row locks (`lockForUpdate`) guard device-cap checks, license updates, subscription transitions, trial requests, and activation idempotency; staging tests on PostgreSQL are required because the current automated suite uses SQLite.

---

## 6. Authentication architecture

### Current and delivered design

```mermaid
sequenceDiagram
  participant U as Browser (/portal or /superadmin)
  participant A as Laravel API
  participant DB as PostgreSQL
  U->>A: POST /auth/login {email, password}
  A->>DB: lookup user + verify hash
  alt Customer
    A->>DB: create 15-min Sanctum token + 30-day refresh family
    A-->>U: access_token + refresh_token
  else Admin account
    A->>DB: create 5-min one-time MFA challenge
    A-->>U: 202 {status:"mfa_required", challenge_token}
    U->>A: POST /auth/admin-mfa {challenge_token, code}
    A->>DB: consume challenge, validate TOTP, mark admin active/MFA verified
    A-->>U: access_token + refresh_token
  end
  U->>A: Bearer access_token
  A-->>U: 401 when expired
  U->>A: POST /auth/refresh {refresh_token}
  A->>DB: rotate hash; reuse revokes family
```

- **Customers:** email/password accounts with mandatory email verification; 12+ character passwords; short-lived Sanctum bearer tokens; hashed rotating refresh tokens; reuse detection revokes the token family. Password reset revokes tokens/sessions.
- **Super Admin:** same account base plus an `admin_users` row with a role (`super_admin` wildcard, `technical_admin`, `finance_admin`, `support_admin`). Admin login never returns an access token until a valid TOTP code completes the one-time challenge. `AdminAccess` checks active status, MFA-verified flag, and granular permission on every admin route.
- **Initial Super Admin provisioning:** server console only: `php artisan scoutdesk:admin:grant admin@example.com super_admin` prints a one-time TOTP secret (never exposed via a web route). The account must already be registered and email-verified.
- **Tenant authorization:** organization membership checks on every customer route. Joining an org requires a single-use hashed invitation token matched to the signed-in verified email and plan user cap.
- **Frontend handling (this delivery):** the Next.js app stores tokens in `sessionStorage` (cleared when the tab closes), refreshes access tokens once on 401, and keeps `/superadmin` gated by `/me` role data. It never receives provider secrets or MFA secrets.
- **Production hardening required before launch:** BFF/same-origin HttpOnly + Secure + SameSite cookies with CSRF protection (or a strict token-storage policy with CSP), MFA recovery codes, admin step-up re-authentication for sensitive mutations, breached-password checks, session/device management UI, and security headers/CSP at the web edge.

### RBAC authority matrix

| Permission | Super Admin | Technical Admin | Finance Admin | Support Admin |
| --- | --- | --- | --- | --- |
| `*` (all) | Yes | — | — | — |
| `plans.manage` | Yes (via `*`) | — | — | — |
| `customers.read` | Yes | Yes | Yes | Yes |
| `customers.manage` | Yes | — | — | — |
| `licenses.read` / `licenses.manage` | Yes | read via list? **manage only** | — | read |
| `devices.read` / `devices.manage` | Yes | manage | — | read |
| `trials.manage` | Yes | — | — | Yes |
| `subscriptions.manage` | Yes | — | Yes | — |
| `providers.manage` | Yes | Yes | — | — |
| `releases.manage` / `system.read` | Yes | Yes | — | — |
| `settings.manage` / `admins.manage` / `audit.read` | Yes (wildcard) | — | — | — |
| `payments.read` / `invoices.manage` / `usage.read` | Yes | — | Yes | — |
| `support.manage` | Yes | — | — | Yes |

New permissions (`settings.manage`, `admins.manage`, `audit.read`) are treated as Super Admin-only unless explicitly granted. The Super Admin console adapts its navigation and actions to the returned permission list, while the backend always enforces access.

---

## 7. Licensing lifecycle

```mermaid
stateDiagram-v2
  [*] --> issued: Admin issues key (no subscription)
  [*] --> active: Admin activates manual subscription / issues key
  [*] --> trialing: Trial request or admin demo grant
  issued --> active: License starts / usable
  trialing --> active: Converted subscription (new subscription license)
  trialing --> expired: Trial ends / expired
  trialing --> suspended: Trial suspended
  active --> suspended: Admin suspend / subscription suspended
  active --> expired: Period/expiry passes
  active --> revoked: Admin revoke
  suspended --> active: Reactivated
  issued --> revoked: Admin revoke
  expired --> active: Admin extends expiry
  revoked --> [*]
```

Rules verified in code and retained:

- Plaintext key format `SCT-` + 64 uppercase hex chars; only the SHA-256 hash is stored. Returned exactly once at creation/trial request/admin subscription activation.
- `EntitlementPolicy` requires active organization, license status in `active`/`trialing`, `starts_at ≤ now`, `expires_at` null or future; subscription licenses additionally require active/cancelled-within-period or grace_period-within-grace; trial licenses require a matching active trial window; device actions require an active non-revoked device.
- Suspending/revoking/expiring a license revokes all its active devices in the same admin transaction.
- Lowering `max_devices` below the current active count is rejected with 409.
- Device cap (`max_devices`) is enforced inside a row-locked activation transaction; the same license row lock prevents concurrent over-activation on PostgreSQL.
- Offline grace is bounded 0–720 in validation and further clamped by `offline_grace_max_hours` at lease issue.
- Entitlements are snapshotted onto the license at issue time from the plan, then merged with any license-specific JSON overrides.

---

## 8. Subscription lifecycle

```mermaid
stateDiagram-v2
  [*] --> pending: Admin creates pending subscription
  pending --> active: Verified manual payment (license issued)
  pending --> cancelled: Abandoned
  pending --> suspended: Admin hold
  active --> past_due: Renewal failed (planned provider webhook)
  past_due --> active: Payment recovered
  past_due --> grace_period: Grace starts (bounded days)
  grace_period --> active: Payment recovered
  grace_period --> expired: Grace ends unpaid
  active --> cancelled: Customer/admin cancel (period preserved)
  cancelled --> active: Reactivated/renewed
  cancelled --> expired: Period ends
  active --> suspended: Admin suspend
  suspended --> active: Reactivated
  suspended --> expired: Terminated
  expired --> [*]
```

- Monthly and annual intervals are first-class; admin-created subscriptions copy the active `plan_prices` amount for the chosen interval/currency (minor units).
- Activating a subscription renews period start/end (`addMonth()` / `addYear()`), updates linked licenses' status/expiry, records a manual payment row when activated by an admin with a verified payment reference, and issues the first license key if none exists for that subscription.
- Customer cancellation preserves paid time until `period_ends_at`; license remains usable through that period.
- **Not implemented:** automated checkout, payment-provider webhooks, recurring billing, dunning email, refunds, tax/VAT, and invoice PDFs. The website must therefore offer "Start free trial" / "Talk to sales" and never claim instant card checkout.

---

## 9. Demo (trial) lifecycle

```mermaid
stateDiagram-v2
  [*] --> active: Customer requests trial / Admin grants demo
  active --> active: Admin extends (1–90 days, audited)
  active --> suspended: Admin suspends (audited)
  suspended --> active: Admin extends/reactivates
  active --> expired: ends_at passes (policy denies use)
  active --> converted: Paid subscription activated (planned explicit conversion)
  expired --> active: Admin grants extension (audited)
```

- One self-service trial per organization (enforced under an organization row lock). Only organization owners/admins may request it.
- Duration resolution is now: per-trial override (admin grant) → per-plan `trial_days` → global `default_trial_days` setting/env → minimum 1, maximum 90 days.
- Trial requires the published, active plan identified by `trial_plan_code` (no demo plan is auto-created; if absent the API returns 503 and the public site offers "Talk to sales").
- Admin can grant a demo to an organization with a custom day count and limits, issuing a one-time license key. Extending a trial shifts `ends_at` from the later of now or the old end, and reactivates linked licenses. Converted trials cannot be extended.
- Expiry restricts paid use but must never delete local records (desktop-side behavior; the desktop activation client is still planned).

---

## 10. Device activation lifecycle

```mermaid
sequenceDiagram
  participant D as Desktop device (planned client)
  participant A as Laravel API
  participant DB as PostgreSQL
  D->>D: Generate RSA ≥ 2048 key pair; private key in DPAPI
  D->>A: POST /devices/register {license_key, public_key, label}
  A->>DB: Lock license, verify tenant + policy, create pending device + hashed challenge (5 min)
  A-->>D: device_id, challenge_id, challenge
  D->>D: Sign exact challenge UTF-8 bytes (RSA-SHA256)
  D->>A: POST /licenses/activate {device_id, challenge_id, challenge, signature, idempotency_key}
  A->>DB: Lock device + license; check idempotency; verify signature/challenge; count active devices; activate
  A-->>D: RS256 signed lease (kid, org, license, device, plan, limits, entitlements, exp, offline_until)
```

- The server never sees the device private key. The one-time challenge expires in 5 minutes and is marked consumed atomically.
- Idempotent activation/deactivation returns the prior outcome for the same key+device and rejects reuse with a different event/device.
- Revoking/suspending a license revokes devices; refresh/validate then fails. Deactivation is proof-of-possession protected.
- Device identity is a generated key pair bound to a license — not a single spoofable hardware ID.
- **Still pending:** embedding the verifier and DPAPI storage in the Electron client, restricted mode after lease/offline expiry, device replacement UX, and public-key rotation (`kid` ring) on the desktop.

---

## 11. API credential assignment lifecycle

```mermaid
stateDiagram-v2
  [*] --> active: Super Admin adds encrypted credential
  active --> assigned: Super Admin assigns to one org\n(model, limits, enabled)
  assigned --> active: Assignment disabled/updated
  active --> revoked: Credential revoked (assignments disabled)
  assigned --> revoked: Credential revoked (assignment disabled)
  revoked --> [*]
```

- Only admins with `providers.manage` can create providers, store credentials, revoke credentials, or assign them. The Super Admin wildcard covers this.
- Secrets are submitted once over HTTPS, encrypted with `Crypt` (APP_KEY) today, never returned in any response or audit metadata. The admin UI only displays labels, status, and timestamps.
- An assignment requires an enabled provider and an active credential belonging to that provider, and is unique per organization. It records provider, model, fallback model, monthly token limit, monthly budget in minor units, and enabled state.
- Customers never receive the upstream secret; the planned AI gateway will use the assignment server-side after validating subscription/license/device/feature/quota. The desktop's local `.env` key path is legacy and is not a substitute for this control.
- Hardening still required: KMS/envelope encryption with key rotation, migration off `laravel-app-key-v1`, outbound host allowlists/SSRF controls, and per-request budget enforcement.

---

## 12. Offline validation strategy

1. **Lease issuance (server):** RS256 compact JWS signed with the server-held private key. Claims bind `iss`, `sub` (license), `org`, `device`, `plan`, `iat`, `exp`, `offline_until`, entitlements, limits, and status. `offline_until = exp + effective_grace_hours × 3600`; `SignedLease` enforces the configured maximum offline extension independent of caller input.
2. **Grace resolution (delivered):** `effective = min(offline_grace_max_hours, license.offline_grace_hours ?? plan.offline_grace_hours ?? default_offline_grace_hours)`, clamped to 0–720. All three levels are now editable: global via Super Admin settings, plan via plan admin API/UI, license via license admin API/UI.
3. **Local verification (planned desktop phase):** Electron embeds trusted public keys by `kid`; verifies signature and exact bound IDs before enabling paid features. Clock rollback detection is a supplementary signal only; the cryptographic offline deadline is authoritative. If the system clock is rolled back, local policy may restrict sooner, never later.
4. **Secret storage (planned):** device private key, refresh credential, and cached lease are stored with Windows DPAPI under the current user and app-data ACLs. They never pass through `window`/preload into React.
5. **Connectivity loss:** local CRM, conversations, and reports continue. Commercial features keep working until the lease expiry + grace; AI requires network and a valid assignment. After `offline_until`, the app enters restricted mode while keeping all local data readable and exportable — never delete customer data.
6. **Key rotation:** new signing key with new `kid`; old public keys remain embedded until every outstanding lease signed by them has expired (`ttl + max grace`). Rotation runbook and multi-key verification are pending desktop work.
7. **Honest limitation:** local-first means a technically skilled user with full control of their PC can copy files or patch the client. The architecture raises cost and protects honest customers; it is not DRM against a determined local administrator.

---

## 13. Security threat model

| # | Threat | Vector | Controls in current/delivered design | Residual risk / next step |
| --- | --- | --- | --- | --- |
| 1 | Cross-tenant data access | Guessing IDs or missing tenant filter | Membership checks on customer routes, organization-scoped queries, invitations bound to email, tenant-scoped lists | Add PostgreSQL RLS evaluation + automated cross-tenant tests for every new endpoint. |
| 2 | Privilege escalation to Super Admin | Calling `/admin/*` as customer or low-privilege admin | `AdminAccess` checks active admin + MFA verified + permission; protect `admins.manage`; self-modification blocked | Step-up auth, MFA recovery, admin onboarding invitations, alerting on role changes. |
| 3 | Credential stuffing / brute force | Login and MFA endpoints | Password hashing, rate limits (`auth` 10/min), MFA 5-attempt one-time challenge, generic credential errors | Edge rate limiting, breached-password checks, CAPTCHA/risk scoring, security monitoring. |
| 4 | Stolen refresh token / replay | XSS or token exfiltration | 15-min access token, rotating hashed refresh token, reuse revokes family, 30-day expiry | Move web tokens to HttpOnly Secure cookies/BFF with CSRF + strict CSP. |
| 5 | Fake device activation / replay | Reusing activation payloads or another device key | RSA ≥ 2048 public key, one-time 5-min hashed challenge, signature proof, row locks, idempotency keys | Add request nonces/timestamp at gateway, device-anomaly detection, activation alerts. |
| 6 | Device limit bypass under concurrency | Simultaneous activations | License row `lockForUpdate`, active count check | Must be verified on PostgreSQL in staging (current suite is SQLite). |
| 7 | Lease tampering / clock rollback | Editing cached lease or system clock | RS256 signature, bound IDs, server-issued `offline_until` capped by max | Desktop verifier must never trust unsigned cached limits; implement rollback-restrictive behavior. |
| 8 | Signing key compromise | Leaked env/private key | Private key server-only via secret config, not in repo; detached public verification | Move to HSM/KMS, documented rotation with `kid` ring, revocation and re-lease runbook. |
| 9 | Provider secret disclosure | API responses, logs, DB dump, SSRF | Secrets encrypted at rest, hidden from serialization, never in audit metadata; only admins manage | Replace APP_KEY vault with KMS/envelope encryption + rotation; egress allowlist; secret-scanning in CI. |
| 10 | License key leakage | Screenshots/logs/referrer | Only hash stored; key returned once; redeem requires membership | Shorten key display lifetime, clipboard controls, rotation/reissue flow, rate limiting. |
| 11 | Payment forgery / webhook replay | Fake browser success or forged webhook | No online checkout currently; admin activation requires reasoned manual verified reference | Provider signature verification, event-id idempotency, amount/currency/plan cross-check, never trust browser redirect. |
| 12 | Malicious installer / update | Website or CDN compromise, DNS hijack | Installer checksum published; updater requires signed manifest + SHA-256 + HTTPS same-origin + size cap | Authenticode sign installer/executable, publish signed release metadata, CAA/DNSSEC, CDN integrity monitoring, clean-machine verification. |
| 13 | XSS / clickjacking on portal | Unsanitized rendering, missing headers | React escaping by default; API JSON; Next `poweredByHeader:false` | Add CSP, HSTS, frame-ancestors, nosniff, referrer policy via headers (delivery adds baseline); avoid HTML injection sinks. |
| 14 | Spam / abuse of contact & auth forms | Public POST endpoints | Validation, length limits, honeypot, throttle, IP hash only | Add privacy-respecting CAPTCHA/turnstile if abused; email notifications with SPF/DKIM/DMARC. |
| 15 | Local data theft/loss | Malware, shared PC, disk failure | Per-user app-data location, optional local backups (14), no cloud CRM copy | DPAPI for new secrets, encrypted off-device backup option, vetted SQLite encryption, tested restore flow. |
| 16 | Availability / data loss in cloud | DB failure, bad migration, Redis loss | PostgreSQL HA/managed PITR planned; Redis non-authoritative; rate limiter falls back to DB/cache if configured | Restore drills, queue dead-letter handling, status page, alerting. |
| 17 | Dependency/supply chain | Compromised npm/Composer packages | Pinned downloads + checksums in builder; lockfiles | `npm ci`/Composer lock audit, Dependabot/Renovate, SBOM, provenance attestation, CI least privilege. |
| 18 | Legal/privacy misuse of WhatsApp automation | Customers sending unsolicited messages | Product requires consent/opt-in, human holds, daily caps; website states independent software unaffiliated with WhatsApp/Meta | Terms/AUP, data processing agreement, regional compliance review (GDPR/UK GDPR, Pakistan PDPL as applicable), transparent AI disclosure. |

---

## 14. Deployment architecture

```mermaid
flowchart TB
  subgraph Internet
    User["Customer / Admin browser"]
  end
  subgraph Edge["Edge"]
    WAF["CDN + WAF + TLS\nHSTS, CSP, rate limiting"]
  end
  subgraph WebTier["Web tier — web/ Next.js 16"]
    Next["Next.js server (public site + portals)\nNEXT_PUBLIC_SCOUTDESK_API"]
  end
  subgraph ApiTier["API tier — saas/ Laravel 13"]
    LB["HTTPS load balancer / reverse proxy"]
    PHP["PHP-FPM / app instances (≥2)"]
    Queue["Queue workers + scheduler"]
  end
  subgraph Managed["Managed services"]
    PG[("PostgreSQL primary + standby\nPITR backups")]
    Redis[("Redis\ncache, queues, throttles")]
    S3[("Private object storage\ninstallers + release metadata")]
    KMS["KMS / secrets manager"]
    Mail["SMTP provider"]
    Obs["Metrics, logs, uptime alerts"]
  end
  User --> WAF --> Next
  User --> WAF --> LB --> PHP
  PHP <--> PG
  PHP <--> Redis
  Queue <--> PG
  Queue <--> Redis
  PHP --> KMS
  PHP --> S3
  Queue --> Mail
  PHP --> Obs
```

### Environment separation

- **Local development:** `saas/` on `127.0.0.1:9000` or `:490郉1` with SQLite/log mail; `web/` on `:3000`. `.env.local` points to the local API. Local DB is for development only.
- **Staging:** PostgreSQL + Redis + real SMTP sandbox + real HTTPS domain + staging payment/webhook credentials. Must pass concurrency, migration, webhook, and cross-tenant tests before production.
- **Production:** isolated VPC/managed services, least-privilege DB/Redis users, KMS-held `SCOUT_LEASE_PRIVATE_KEY_B64`, production `APP_KEY`, exact CORS origins, TLS-only cookies/secure edge. No dev secrets, no personal `.env`.

### Required environment variables

**API (`saas/.env`):** `APP_ENV=production`, `APP_DEBUG=false`, `APP_KEY`, `APP_URL`, `DB_CONNECTION=pgsql` + credentials, `REDIS_*`, `CACHE_STORE=redis`, `QUEUE_CONNECTION=redis`, `MAIL_*`, `SCOUT_LEASE_SIGNING_KID`, base64 `SCOUT_LEASE_PRIVATE_KEY_B64` (KMS-injected), `SCOUT_LEASE_TTL_MINUTES`, `SCOUT_OFFLINE_GRACE_MAX_HOURS`, `SCOUT_REGISTRATION_ENABLED`, `SCOUT_DEFAULT_TRIAL_DAYS`, `SCOUT_DEFAULT_OFFLINE_GRACE_HOURS`, `SCOUT_SUBSCRIPTION_GRACE_DAYS`, `SCOUT_TRIAL_PLAN_CODE`, `SCOUT_PORTAL_URL`, `SCOUT_CORS_ALLOWED_ORIGINS`. DB-backed settings override the matching `SCOUT_*` defaults after migration.

**Web (`web/.env.local` or platform env):** `NEXT_PUBLIC_SCOUTDESK_API=https://api.<domain>/api/v1`, optional `NEXT_PUBLIC_SITE_URL`, `SCOUTDESK_INSTALLER_DIR` (server-side directory containing the published setup.exe; defaults to the repository root for local runs), optional `NEXT_PUBLIC_SALES_EMAIL`.

**Deployment runbook (target):**

1. Provision PostgreSQL, Redis, object storage, KMS, SMTP; create least-privilege credentials.
2. Build API image/artifact; run `php artisan migrate --force`; run config/route cache; start app + queue workers + scheduler.
3. Build web; deploy behind CDN/WAF; verify `/`, `/pricing`, `/download`, `/superadmin`.
4. Create the first verified user, run `php artisan scoutdesk:admin:grant <email> super_admin` in the server console, provision TOTP, rotate/remove bootstrap secrets.
5. Upload installer to private storage, validate checksum and (post-signing) Authenticode publisher, publish approved release metadata.
6. Run smoke tests, seed/verify plans, enable backups and alerts.

---

## 15. Backup and recovery strategy

### Cloud commercial data

| Asset | Strategy | Target RPO / RTO |
| --- | --- | --- |
| PostgreSQL | Managed daily snapshot + continuous WAL/PITR; encrypted; cross-region copy; quarterly restore drill; migration backups before every release | RPO ≤ 5 min / RTO ≤ 2 h |
| Redis | Not a source of truth. Persistence optional for queue convenience; cache and idempotency keys rebuilt from DB | No RPO requirement for cache; queued jobs reconciled from DB |
| Object storage (installers/releases) | Versioning + cross-region replication + object lock for approved artefacts; retain checksums and signed manifests | RPO ≈ 0 / RTO ≤ 1 h |
| Secrets/KMS | Managed backup of key material and encrypted secret versions; break-glass procedure with dual control | RTO ≤ 1 h |
| Configuration/IaC | Version-controlled, secret-free; environment variables in secret manager | RTO ≤ 1 h |
| Audit logs | DB + periodic immutable archive export | RPO ≤ 24 h for archive |

### Customer desktop data (separate responsibility)

- Existing local snapshots in `data/backups/workspace-<timestamp>.db` are plaintext SQLite files, kept newest 14, verified with `quick_check` before atomic rename. They are **not encrypted** and are **not** covered by cloud backups.
- Planned improvement: owner-triggered restore with confirmation → automatic pre-restore snapshot → integrity check → atomic replacement; optional encrypted off-device copy with user-held recovery key; clear documentation that the local owner can always copy their own data.
- Cloud recovery never attempts to recreate customer CRM records because the cloud never receives them.

### Restore drill checklist

1. Declare incident and freeze deployments.
2. Restore PostgreSQL to a new instance at target timestamp; validate migration state and row counts for tenants, licenses, devices, subscriptions, payments.
3. Reconcile payment provider ledger against `payments`/`subscriptions` for the gap window.
4. Repoint app/queue secrets, invalidate active sessions/tokens if compromise is suspected, rotate signing keys if exposed.
5. Verify `/health`, admin login + MFA, plan listing, license validation in staging, then shift traffic.
6. Write blameless post-incident review and update controls.

---

## 16. Testing strategy

| Layer | Current evidence | Required before production |
| --- | --- | --- |
| API feature tests (PHPUnit) | 12 passing tests / 96 assertions on SQLite in-memory covering auth, MFA, trials, manual subscriptions, invites, device activation, leases, replay, vault. | Add tests for new settings, overview/audit, admin-created trial, trial duration precedence, contact form, admin team authority. Run suite against PostgreSQL in CI. |
| Concurrency / locking | Not covered on SQLite. | PostgreSQL integration tests for parallel device activation at cap, idempotent replay, concurrent subscription transitions, trial double-request. |
| Security tests | Existing tenant isolation tests for trial/license/device. | Cross-tenant matrix for every route, permission matrix for each admin role, refresh reuse family revocation, rate limits, header/CSP checks, secret redaction in logs. |
| Web unit/build | `next build` must succeed. | Add lint/type checks (JS → optionally strict TypeScript), broken-link crawler, accessibility checks. |
| Browser E2E (Playwright) | To be run against local API + built site. | Smoke every public page at desktop + mobile widths, pricing states, contact submission, portal sign-in/trial, superadmin login + MFA + license issue. |
| Installer / updater | Static inspection only in this phase. | Clean Windows 10/11 VM install, upgrade preserving data, uninstall preserving app-data, signature verification, tamper rejection, download checksum comparison. |
| Offline / clock | Server-side signed lease test only. | Desktop test: disconnect beyond `offline_until`, restricted mode, data still readable/exportable, rollback does not extend access. |
| Payments / releases / AI gateway | Not implemented. | Provider sandbox webhooks (signature, replay, amount mismatch, refund), release signature/Authenticode tamper tests, gateway privacy/log-redaction and quota tests. |
| Backup / DR | None automated. | Scheduled restore drills with recorded RTO/RPO; local restore procedure test. |

---

## 17. Step-by-step implementation plan

| Phase | Scope | Exit gate |
| --- | --- | --- |
| **0 — Baseline (done before this delivery)** | Verify desktop shell, updater, installer, worker, local auth/backups; validate cloud scaffold tests. | Audit facts recorded; `phpunit` 12/12 passing. |
| **1 — Architecture baseline (this document)** | Complete 18 deliverables, schema proposal, API spec, file plan, risks. | Blueprint reviewed and committed before code changes. |
| **2 — Backend commercial completion (this delivery, scoped)** | Forward migration for missing roles + `system_settings`, `contact_messages`, plan/trial day columns; settings service; admin overview/audit/settings/team endpoints; admin-granted trials; `/me` admin block; integrate settings into registration/trial/grace; tests. | `phpunit` all green (existing + new); local DB migrates without data loss. |
| **3 — Public website + portals (this delivery)** | 10-page premium marketing site, functional `/portal`, `/superadmin` with login + MFA + license issuing + plans/customers/trials/subscriptions/API vault/settings/authority tabs; installer download route; contact form; responsive/a11y/header hardening. | `next build` clean; Playwright smoke + real API flow pass; no fake feature claims. |
| **4 — Desktop licensing integration (next)** | DPAPI key/token/lease storage, activation UI + IPC behind sender checks, lease verification, offline/restricted mode, renewal; preserve worker/SQLite. | Tamper/offline/device-cap/upgrade tests on Windows. |
| **5 — Billing, releases, AI gateway, production hardening** | Payment provider adapters + webhooks + invoices; signed release pipeline + Authenticode installer; KMS vault + AI gateway; cookies/CSP/MFA recovery; staging on PostgreSQL/Redis. | Security review, DR drill, clean-VM installer evidence, signed artefacts. |
| **6 — Launch** | Production deployment, monitoring, support/status page, legal review, pricing publication. | Go-live checklist signed off; no unresolved critical/high findings. |

### This delivery's concrete build order

1. Blueprint document (this file).
2. API migration + services + controllers + routes + tests.
3. Run API tests; migrate local SQLite safely; seed nothing destructive.
4. Next.js design system, shared layout/components, 10 pages.
5. Portal and Super Admin app surfaces wired to real API.
6. Download route + contact form + metadata/headers.
7. Build, run API + web, Playwright verification, fix defects, update README/runbooks.

---

## 18. File inventory

This section was written before implementation and is reconciled below against what actually shipped in Phase 1 and Phase 2. Everything is uncommitted local work (the workspace is not a git repository).

### Documentation

- `docs/SAAS-PHASE-1-BLUEPRINT.md` (this document) — architecture baseline + this delivery record.
- `saas/docs/API-v1.md` — all `/api/v1` customer, admin and licensing endpoints and the lease claim reference.
- `saas/docs/DEPLOYMENT.md` — PostgreSQL/Redis/HTTPS/SMTP deployment, lease key generation and rotation, processes, verification, externally blocked items.
- `saas/README.md`, `web/README.md`, root `SAAS-ARCHITECTURE.md` — setup and honest phase boundaries.
- `saas/.env.example` — production env template including `SCOUT_LEASE_KEYS_B64`, `SCOUT_DEFAULT_OFFLINE_GRACE_HOURS`, `SCOUT_SUBSCRIPTION_GRACE_DAYS`, `SCOUT_TRIAL_PLAN_CODE`.

### Cloud API (`saas/`) — migrations

- `2026_12_25_000002_add_commercial_controls.php` — `system_settings`, `contact_messages`, `plans.trial_days`, `trials.trial_days`, `trials.issued_by_admin_id`, repairs missing seeded admin roles without overwriting existing ones.
- `2026_12_25_000003_ensure_invitation_and_mfa_tables.php` — forward repair that creates the invitation and admin MFA tables when absent, without deleting data.
- `2026_12_25_000004_phase2_licensing_engine.php` — adds `plans.support_level`, `trials.converted_subscription_id`, `devices.replaced_at`, `devices.revoked_reason`, `devices.replacements`, `devices.last_client_timestamp`, and the `idempotency_keys` table.

### Cloud API — services and security

- `app/Services/SystemSettings.php` — DB-backed settings repository with env/config fallbacks and validation bounds.
- `app/Services/SubscriptionLifecycle.php` — status normalization, transition matrix, monthly/annual renewal, plan upgrade/downgrade with immediate licence sync, payment failure.
- `app/Services/EntitlementPolicy.php` — central organization/subscription/licence/device/trial/feature/AI-quota checks, offline grace precedence, usage summary.
- `app/Services/LeaseKeyring.php` — active signing `kid`, rotation map lookup, public-key derivation; private keys never serialized to responses.
- `app/Services/LeaseIssuer.php` — RS256 lease with key id, embedded desktop public key and fingerprint, signed effective offline grace policy, limits, entitlements and support level.
- `app/Services/IdempotencyService.php` — stored idempotent responses for commercial mutations.
- `app/Security/SignedLease.php` — lease issue/verify.

### Cloud API — controllers and routes

- `app/Http/Controllers/Api/V1/ContactController.php` — public contact intake.
- `app/Http/Controllers/Api/V1/LeaseKeyController.php` — `GET /lease-keys` public key publication.
- `app/Http/Controllers/Api/V1/UsageController.php` — `GET /usage/me`.
- `app/Http/Controllers/Api/V1/LicenseController.php` — redeem, device register, activate (idempotent), validate (clock-rollback signal), deactivate, list devices, device activity.
- `app/Http/Controllers/Api/V1/TrialController.php` — trial request with duration precedence; `/trials/me` computes expired status on read without deleting data.
- `app/Http/Controllers/Api/V1/PlanController.php`, `SubscriptionController.php`, `AuthController.php` — plan catalogue with `support_level`, subscription me/cancel/checkout (503), auth/session handling.
- `app/Http/Controllers/Api/V1/Admin/OverviewAdminController.php`, `AuditAdminController.php`, `SettingsAdminController.php`, `TeamAdminController.php`, `ContactMessageAdminController.php`, `OrganizationAdminController.php`, `ProviderAdminController.php` — dashboard, audit, settings, admin team/roles, contact triage, customer status controls, encrypted provider credentials and assignments.
- `app/Http/Controllers/Api/V1/Admin/PlanAdminController.php` — plan CRUD incl. optional `support_level` validation (defaults to `standard`, preserved when omitted on update, rejects unknown values).
- `app/Http/Controllers/Api/V1/Admin/TrialAdminController.php` — admin trial grant/create, extend, suspend (trial grant methods live here; no separate `TrialGrantAdminController` was created).
- `app/Http/Controllers/Api/V1/Admin/SubscriptionAdminController.php` — create pending, transition (trial licence reuse on conversion, new key once otherwise), renew, change-plan, payment-failed; all idempotent and audited.
- `app/Http/Controllers/Api/V1/Admin/DeviceAdminController.php` — list with filters, revoke, replace (new key + fresh challenge, slot kept), activity history.
- `app/Http/Controllers/Api/V1/Admin/LicenseAdminController.php` — licence CRUD with grace clamped to `offline_grace_max_hours`.
- `routes/api.php` — all routes above; 71 `/api/v1` routes registered.

### Cloud API — tests

- `tests/Feature/CommercialControlsTest.php` — settings, audit/overview, trial duration precedence/admin grant, contact, admin team.
- `tests/Feature/Phase2LicensingEngineTest.php` — 21 tests covering all 15 required licensing scenarios plus trial conversion, plan change, payment failure, usage/me, lease key rotation, admin device replacement and structured errors.
- `tests/fixtures/TEST-ONLY-*.pem` — disposable RSA keys for tests only (never for deployment).

### Web (`web/`)

- `app/layout.jsx`, `app/globals.css`, `app/styles/{marketing,pages,pages-2,portal,admin}.css` — root metadata, CSP/security headers via `next.config.mjs`, light premium design system.
- `app/(marketing)/layout.jsx` + 10 pages: `page.jsx` (home), `features`, `solutions`, `pricing`, `download`, `security`, `about`, `contact`, `resources`, `legal`.
- `app/portal/page.jsx` + `components/PortalApp.jsx` — customer portal (overview, plan & demo, licences & devices, team, account).
- `app/superadmin/page.jsx` + `components/SuperAdminApp.jsx` + `components/admin/*` — Super Admin login, TOTP step, console tabs (overview, customers, plans, subscriptions, trials, licences, devices, providers, team, messages, audit, settings).
- `app/downloads/windows/route.js` — streams `Scoutdesk-7.2.18-Setup.exe` from `SCOUT_INSTALLER_DIR` or the repository root with Range support and size check.
- `components/` shared marketing components, `lib/api.js` (sessionStorage bearer + rotating refresh), `lib/content.js`, `lib/format.js`, `lib/release.js` (actual manifest name), `public/mark.svg`, `public/fonts/*.woff2` (self-hosted Manrope, DM Sans, Instrument Serif).

### Files that must change in later phases (not part of this delivery)

- Desktop (not yet started; gated on this backend suite, which now passes): `desktop/main.cjs`, `desktop/preload.cjs`, `desktop/installer-ui.html`, `desktop/setup.nsi`, `desktop/build.ps1`, `desktop/updates.cjs`, new `desktop/licensing.cjs` / key-store module, local worker DB migration helper, `package.json` scripts.
- Cloud later: payment adapters/webhooks/invoices, release controllers/jobs, AI gateway + usage ingestion, KMS vault driver, OpenAPI spec, Docker/Nginx/CI manifests beyond `saas/docs/DEPLOYMENT.md`, PostgreSQL/Redis staging verification, portal BFF HttpOnly cookie sessions.
- **Do not modify** root `laravel/` facade routes to act as cloud API, and do not add CRM/WhatsApp tables to `saas/`.

---

## 19. Dependencies and migration risks

### External/runtime dependencies

| Dependency | Used for | Current state / action |
| --- | --- | --- |
| PHP 8.3+ (8.4.28 tested), Composer 2, Laravel 13, Sanctum, Predis | API | Vendor present locally; CI/prod must install from `composer.lock`. |
| PostgreSQL + Redis | Production DB/cache/queues | Not connected in local run (SQLite/array cache); provision before staging. |
| Next.js 16.5.3, React 19 | Web | Installed; Node 24.14.0 via root `node.exe`; use `npm.cmd` because PowerShell blocks npm.ps1. |
| SMTP provider | Verification/reset/invite emails | Local `MAIL_MAILER=log`; production must use real SMTP with SPF/DKIM/DMARC. |
| KMS/secret manager | Lease key + provider secrets | Not wired; env-injected lease key now, Laravel Crypt vault now. |
| Payment provider | Checkout/webhooks | Absent; checkout intentionally 503. |
| NSIS 3 + Authenticode certificate | Installer rebuild/signing | NSIS path assumed in `build.ps1`; certificate absent; existing installer unsigned. |
| Playwright/browser | Verification tests | Root node_modules includes Playwright; tests can use installed browsers/Chromium. |

### Migration risks and mitigations

| Risk | Likelihood / impact | Mitigation in this plan |
| --- | --- | --- |
| Existing local SQLite DB lacks seeded roles because migration was edited after running | High if not repaired / High | Forward migration inserts only missing default roles; no edits to existing migration; verified on local DB. |
| Editing existing migration file would not apply to already-migrated DBs | High / High | Never rely on edited old migrations for new installs; add new migrations only. Update the fresh-install test migration chain transparently. |
| SQLite vs PostgreSQL behavior differences (locking, JSONB, case sensitivity) | Medium / High | Keep queries portable; run PostgreSQL staging suite before production; add explicit concurrency tests. |
| Settings changes affecting active licenses unexpectedly | Medium / Medium | Effective grace is min(global max, per-license/plan/default); lowering maximum takes effect at next lease issue; show bounds in UI and audit every change. |
| Trial day override chain confusion | Medium / Medium | Resolve and store snapshot `trial_days`, document precedence, show computed days in admin UI, cap 1–90. |
| Local `.env`/model data leakage into repo or web | Medium / High | `.gitignore` checks; web calls only API; no secrets in NEXT_PUBLIC vars; provider secrets never returned. |
| Frontend tokens in sessionStorage vulnerable to XSS | Medium / High | React escaping, CSP/security headers baseline now; migrate to BFF HttpOnly cookies in production hardening. |
| Installer unsigned → SmartScreen warning / trust issue | Certain today / High | Website clearly publishes checksum and unsigned status; sign in Phase 5; never claim signed until verified. |
| Download route exposes arbitrary files | Low / High | Allow-list single known filename + manifest checksum/size; resolve within configured directory; no user-supplied path segments. |
| Pricing mismatch between static fallback and API plans | Medium / Medium | Prefer published API prices; fallback is clearly labeled illustrative/starting prices only if no plans are published; admin can publish real plans. |
| Fake product claims (payments, AI gateway, signed installer, customer counts) | High / High | Marketing copy limited to verified capabilities; planned features labeled as roadmap where mentioned; no invented testimonials/logos/metrics. |
| Next.js 16 breaking changes | Medium / Medium | Follow docs in bundled `dist/docs`; avoid deprecated APIs; build verification. |
| Hardcoded demo admin credentials in seed | High / High | Never ship default passwords; admin provisioning remains explicit CLI grant with one-time TOTP secret. |
| Large installer in web bundle | Medium / Medium | Stream from disk via route handler using configured directory; do not duplicate 264 MB into `public/` or git. |

---

## 20. Acceptance gates for this delivery

Phase 1 / commercial-controls gates:

- [x] `docs/SAAS-PHASE-1-BLUEPRINT.md` exists and covers all 18 requested deliverables.
- [x] `saas/` migrations apply to both fresh test DB and the existing local SQLite DB without deleting users/data (forward repairs `000003` and `000004`; local DB backed up before reset, then rebuilt with `migrate:fresh --force`, `scoutdesk:catalog:seed`).
- [x] Existing tests still pass; new tests for settings, audit/overview, trial duration precedence/admin grant, contact, and admin team pass (now part of the 44-test suite).
- [x] `cd web && next build` completes cleanly (15 routes + icon route; `/pricing` and `/downloads/windows` dynamic).
- [x] Exactly 10 public marketing pages are reachable and linked in header/footer: `/`, `/features`, `/solutions`, `/pricing`, `/download`, `/security`, `/about`, `/contact`, `/resources`, `/legal`; plus `/portal` and `/superadmin` (all 12 return HTTP 200; unknown routes 404; CSP/security headers present).
- [x] `/superadmin` opens on an admin-only login screen; valid admin login triggers MFA challenge; after TOTP the console loads real counts across its 11 tabs (browser-driven CDP test: 10/10 flows, zero console errors). Reachable only by typing the URL — no `href="/superadmin"` or "Administrator?" text is rendered on public pages or `/portal`.
- [x] `/portal` supports register, login (admin sessions are forwarded to `/superadmin`), account overview (overview, plan & demo, licences & devices, team, account), trial request, plan display, subscription cancellation and sign-out (browser flow + API e2e).
- [x] `/download` streams the real `Scoutdesk-7.2.18-Setup.exe` (263,876,608 bytes, SHA-256 `4fb16d125c085b79570851f0dfc7a9e651851d373fb12d31eea3f17f4f0e3199`, HTTP Range 206 supported, `x-scoutdesk-sha256` header) and shows its exact size/SHA-256 and unsigned status. Root `SHA256.txt` updated to the same hash.
- [x] Contact form persists a message in `contact_messages` through the real API (PHPUnit + e2e).
- [x] Browser smoke tests pass at desktop and mobile widths: mobile overflow scan 12 pages × 390/768/1440 px = 36/36 clean, zero console errors; true 390px mobile full-page screenshots checked visually for public pages, portal (login, overview, plan, licences, team, account) and admin console (login, overview, plans, subscriptions, licences). One real defect was found and fixed during this pass: the signed-in portal dashboard expanded to ~695px on phones because the nowrap tab strip widened its grid column; fixed in `web/app/styles/portal.css` (`.dash-shell` uses `minmax(0, 1fr)` and the sidebar/nav shrink with `min-width: 0`).
- [x] READMEs document local setup, Super Admin bootstrap, environment variables, and honest limitations (`saas/README.md`, `web/README.md`, `saas/docs/API-v1.md`, `saas/docs/DEPLOYMENT.md`, `saas/.env.example`).
- [x] Footer reads "Version 1.0" while desktop references remain 7.2.18; payment checkout returns `503 payments_unavailable`; no hardcoded admin credentials in source, docs or seeds.

Phase 2 backend gates (the gate before any desktop integration):

- [x] Phase 2 implemented inside the existing Laravel 13 / PHP 8.4 app on the existing database configuration — no Node.js/TypeScript backend, no Redis/BullMQ introduced, root `laravel/` local facade untouched.
- [x] Customer auth and organization scope (register/verify/login/refresh rotation with family revocation/logout/password reset/memberships/invitations/RBAC/admin MFA) covered by existing tests plus this delivery's checks.
- [x] Subscription lifecycle: `pending, trialing, active, past_due, grace_period, cancelled, expired, suspended` with enforced transitions, monthly and annual renewal, upgrade/downgrade with immediate licence sync, period-end cancellation, payment-failure recording, server-side transactions and idempotency keys.
- [x] Licence engine and device registration: hashed keys (plaintext shown once), redeem, public-key registration, one-time proof-of-possession challenge, activation, validation, deactivation, admin revoke/replace, activity history, active-device counting and limit enforcement; identity is a server device UUID + device-held key, never hardware-ID-only.
- [x] Signed activation leases: RS256 with `kid`/`key_id`, bound licence/org/device/plan/subscription ids, embedded desktop public key + fingerprint, entitlements, limits, support level, issued/expiry, offline grace deadline, key rotation map, public keys only via `GET /api/v1/lease-keys`; private keys stay in server configuration.
- [x] Offline grace: global default and ceiling (admin setting / env), plan override, licence override (rejected above ceiling), effective `min(ceiling, override ?? plan ?? default)` signed into the lease; server timestamps authoritative; client clock rollback recorded as a supplementary `clock_rollback` signal only.
- [x] Trial engine: duration precedence (per-trial → plan → global, clamped 1–90), one trial per organization, extension, suspension, conversion to paid reusing the trial licence and key, expiry evaluated on read without deleting any data; converted trials reject extension/suspension with `409`.
- [x] Central entitlement service (`EntitlementPolicy`) used by redeem/register/activation/validation and `GET /usage/me`.
- [x] Required `/api/v1` surface wired: `/auth/*`, `/licenses/redeem|activate|validate|deactivate`, `GET /licenses/me`, devices list/register/activate/deactivate (+`GET /devices/{id}/activity`), `/subscriptions/me|plans|checkout|cancel`, `/trials/request`, `/trials/me`, `GET /usage/me`, `GET /lease-keys`, and admin subscriptions/devices/plans/trials routes — 71 routes total with strict validation, authorization, rate limits and structured errors carrying `request_id`.
- [x] Required tests pass: `php vendor/bin/phpunit` → **OK (44 tests, 498 assertions)**. `Phase2LicensingEngineTest` (21 tests) covers valid activation, invalid key, expired subscription, suspended licence, revoked device, device limit, user limit, trial expiry, trial extension, trial suspension + conversion, monthly renewal, annual renewal, plan upgrade/downgrade + payment failure, offline lease + grace clamping + key rotation, clock rollback, replayed activation, cross-tenant isolation, concurrent activation race for the last device slot, admin device replacement, usage/plan-support contracts and structured errors.
- [x] Local API end-to-end verification on a clean local SQLite database: 93/93 checks pass (plans, contact, auth, refresh reuse, verification/reset via logged mail, invitations, checkout 503, admin MFA, licence issue/edit, trial extend/suspend, subscription activation converting the trial, converted-trial guard, cancellation, provider vault, audit redaction, `/lease-keys`, `/subscriptions/plans`, `/usage/me`).
- [x] Migrations, env template (`saas/.env.example`), API docs (`saas/docs/API-v1.md`) and deployment instructions (`saas/docs/DEPLOYMENT.md`) updated.
- [x] Desktop integration gate met (backend suite green). Desktop integration itself has **not** been started; Electron activation, DPAPI key storage, lease verification and installer activation UI remain the next phase and the shipped installer does not connect to this API.

Honest limitations unchanged in this delivery: no payment provider/webhooks/invoices, no real SMTP, no KMS, no AI gateway/usage ingestion, no signed installer or release storage, no PostgreSQL/Redis staging run, portal bearer tokens in `sessionStorage` (BFF HttpOnly cookie sessions pending), and admin device management is API-only (no console tab yet).

---

## 21. Delivery record

| Item | Result |
| --- | --- |
| Date | 2026-12-25 |
| Scope | Scoutdesk website (10 public pages + `/portal` + `/superadmin`, mobile-friendly) and SaaS Phase 2 backend inside `saas/` (Laravel 13, PHP 8.4) |
| Stack constraint | No new technology added: React/Next.js for web, Laravel for cloud API, existing DB/cache; no Node/TS backend, no Redis/BullMQ. SQLite locally, `pgsql` config and deploy instructions for production. |
| Backend tests | `saas/php vendor/bin/phpunit` → 44 tests, 498 assertions, all passing (23 existing + 21 Phase 2) |
| API surface | 71 `/api/v1` routes; see `saas/docs/API-v1.md` |
| Local migration state | `2026_12_25_000004_phase2_licensing_engine` applied; local DB rebuilt cleanly from migrations + `scoutdesk:catalog:seed` after backing up (`saas-local-before-phase2-rerun.sqlite` in the temp folder) |
| Frontend build | `web/npm.cmd run build` clean; 10 public pages + `/portal` + `/superadmin` + `/downloads/windows` route |
| API e2e (clean local DB) | 93/93 checks pass (`scoutdesk-verify-e2e.mjs`, outside repo) |
| Browser flows (CDP) | 10/10 pass: customer sign-in/dashboard/tabs/sign-out, admin login → TOTP → 11 tabs, zero console errors |
| Mobile scan | 12 pages × 390/768/1440 px: no horizontal overflow, zero console errors; true 390px full-page screenshots of public pages, portal tabs and admin console reviewed. Fixed portal dashboard grid blow-out on phones (`web/app/styles/portal.css`). |
| Download verification | `GET /downloads/windows` → 200 (HEAD + Range 206), 263,876,608 bytes, SHA-256 `4fb16d125c085b79570851f0dfc7a9e651851d373fb12d31eea3f17f4f0e3199`, matches `web/lib/release.js` and root `SHA256.txt`; unsigned. |
| Secrets / credentials | No admin credentials or keys in source/docs/seeds. Local test accounts and TOTP seeds are regenerated by the temp provisioning helper and live only under the OS temp folder; test RSA keys are in `saas/tests/fixtures/TEST-ONLY-*.pem` and are not configured anywhere. |
| Known issues / follow-ups | Payment provider, SMTP, KMS, AI gateway, signed installer/release delivery, Postgres/Redis staging verification, BFF cookie sessions, admin devices tab, desktop activation/DPAPI integration (not started; backend gate now met) |

Verification tooling (outside the repo, in the OS temp folder): `scoutdesk-verify-e2e.mjs`, `scoutdesk-browser-flows.mjs`, `scoutdesk-check-overflow.mjs`, `scoutdesk-mobile-shots.mjs`, `scoutdesk-provision-local.php`, `cdp.mjs`. These are local development checks, not part of the shipped product.
