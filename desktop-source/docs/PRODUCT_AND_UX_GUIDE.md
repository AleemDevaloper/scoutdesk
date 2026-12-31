# Scoutdesk Product, UI/UX, and Feature Guide

**Review date:** 2026-12-31

## Product purpose

Scoutdesk is a Windows sales and customer-conversation workspace. It combines a local CRM, WhatsApp campaign and inbox controls, AI-assisted customer replies, business training/memory, human handovers, and organization licensing. The goal is to help a team track what it knows and what it has actually done while keeping lead and conversation records on the desktop PC.

## Products and user types

### Desktop app

- **Sales owner/admin:** manages leads, stages, settings, AI rules, team access, campaign approvals, local backup, and licensing.
- **Sales operator:** manages assigned leads and conversations under granted workspace permissions.
- **AI agent:** observes permitted conversation context, drafts/chooses replies, and performs guarded browser actions; it is not a human account and should not be presented as guaranteed autonomous judgment.
- **Human reviewer:** resolves uncertainty, opt-outs, high-risk requests, sales handovers, and send failures.

### Website

- **Public visitor:** learns about Scoutdesk and downloads the Windows installer through `/download`.
- **Customer portal user:** checks organization, subscription, licenses, registered devices, usage, billing, support, and security.
- **Super Admin:** provisions organizations and user credentials, manages customers/devices/licenses, assigns service/API configuration, and controls releases.

## Main desktop areas

| Area | Purpose and expected state |
| --- | --- |
| Overview | Current sales summary, pipeline stages, lead activity, connections, and inbox health. Stage counts come from the actual lead stage values. |
| Leads | Manage lead contact data, consent evidence, tags, notes, ownership, and stage. Consent evidence is distinct from a stage label. |
| WhatsApp | Review campaign, recipients, activity, AI inbox, reports, and first-contact limits. Attempts awaiting verification must remain visible for review. |
| WhatsApp live | Show linked WhatsApp Web, connection state, screenshot/step controls, AI assistant status, and chat activity. |
| Conversations | Keep observed customer and team messages together by contact. Inbound customer turns should persist even when the AI does not reply. |
| AI Control Center | Configure rules and monitoring, inspect unanswered/held work, run diagnostics, and see recent model activity. |
| Business training and AI memory | Provide approved business facts and reviewed conversation lessons as context; these features do not retrain model weights. |
| Sales desk and handovers | Track bookings, follow-ups, human review, priority, and revenue signals. |
| Users & access | Manage local workspace users/roles. This is separate from website Super Admin customer-account provisioning. |
| Settings | Manage business details, outreach limits, AI provider/connection, follow-up behavior, and local workspace preferences. |

## Login and activation UX

- Normal first activation is a single centered form with email, password, and one organization licence key.
- After successful online activation the desktop enters the local workspace without a second username/password form.
- The password should be masked by default, with a visible show/hide control and keyboard accessible label.
- Errors should explain whether credentials, licence validity, device capacity, network, or saved device identity failed, without exposing tokens or internal exceptions.
- Expired/revoked access should stop AI/inbox/campaign work and return to activation. Renewal should recover the existing local organization workspace and data.

## Customer portal and Super Admin

### Customer portal

Portal navigation covers Dashboard, My organisation, Team members, Subscription, Licenses, Devices, Usage, API assignment, Billing, Invoices, Notifications, Support, and Security. The customer Downloads tab is removed. Public website `/download` is the installer download entry.

Customer portal accounts are created and credentials are set by Super Admin. Account owners can manage permitted organization data and team members according to role, but cannot create their own customer portal identity through a public sign-up path.

### Super Admin

- Commercial > Customers includes Add customer, which creates the organization and first owner account together.
- Super Admin can manage customer users (create, edit, delete) and registered devices (including deleting device records).
- Staff may see only the areas and actions allowed by explicit server-side role grants.
- Destructive actions should identify the target, explain the effect on access, and provide a clear result/error state.
- Device deletion/revocation affects future desktop validation; local customer data remains local.

## Interaction and visual design rules

- Keep the desktop navigation rail dark in both light and dark workspace themes, as requested; theme changes apply to the content surface.
- Use a consistent type scale, 8-point spacing rhythm, aligned form labels, visible section headings, and restrained card shadows/borders.
- Avoid low-contrast pastel text, blank oversized sections, clipped horizontal menus, buttons that look disabled while active, and hover-only information.
- Buttons need distinct primary, secondary, danger, and disabled states. Hover/focus should improve contrast and edge clarity without shifting layout.
- Interactive controls need visible keyboard focus, descriptive accessible names, and a practical hit target.
- Responsive login/activation panels should fit available viewport height and width; content should scroll inside a sensible page rather than cut off the action button.
- Animated cursor/progress feedback should track actual automation stages: opening, verifying recipient, reading, thinking, typing, sending, and confirming. It must not imply success before confirmation.

## Automation state vocabulary

Use precise states so dashboard numbers do not mislead:

1. **Queued / New:** lead exists, no verified opening is recorded.
2. **Attempt recorded:** a send action began but delivery/result is uncertain.
3. **Message visible / Contacted:** a matching outgoing message is visible in the verified chat. This does not prove delivery to the recipient.
4. **In conversation:** an inbound customer turn and/or verified AI reply exists.
5. **Needs review / Human hold:** identity, model, policy, dialog, delivery, or sales intent requires a person.
6. **Booked / Converted / Closed:** explicit business outcome was recorded.

## AI behavior expectations

- Read the newest inbound turn and relevant prior conversation before generating a response.
- Preserve customer text in Conversations before calling an external model.
- Use approved business facts, supported language, and customer-specific context. Ask a concise clarifying question when information is missing.
- Avoid inventing prices, availability, legal terms, or commitments. Escalate if policy requires.
- Do not reply to a stale, already answered, unsupported group, opt-out, unverifiable, or conflicting conversation.
- One verified inbound event should not result in multiple sends. Record attempts and reconcile before retrying.
- If screenshots are enabled, use them with conversation text and recipient identity checks. A blank or loading screenshot should lead to wait/retry/review, not an invented message.
- If AI/model connection is unavailable, say so in app state and leave the customer turn visible for a human.

## Customer-facing website details

- `/` and marketing routes explain capabilities and requirements.
- `/download` serves the current approved release when configured, otherwise the static release metadata points to the repository's bundled installer.
- `/portal` is the customer self-service area.
- `/superadmin` is the protected operational/admin console.
- Website code is React Router + Vite; Laravel is the API/backend. Do not use the retired Next.js app as the frontend source of truth.

## Known operational limits to communicate honestly

- WhatsApp Web is an external UI and can change. Automation requires an active linked session and may need human review.
- A screenshot is not a guaranteed semantic record of every message. DOM text and visible message IDs are used where possible; missing identifiers require caution.
- A visible outgoing bubble indicates the browser shows a message, not that the contact received/read it.
- AI quality depends on the configured model, provider availability, context, language, business facts, and quota.
- Customer/device activation can be blocked by an expired license, exhausted device capacity, or a mismatched device public key even when the portal has stale status.
- An unsigned setup file may trigger Windows warnings and is for local testing, not a production release.
