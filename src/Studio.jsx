import {Icon as CloseGlyph721} from "./ui"
import { Memory } from "./Continuity";
import { ask } from "./popup";
import { Face } from "./Home";
import React, { useState, useEffect, useRef } from "react";
import { api } from "./lib";
import { Button } from "./ui";
import { DISPLAY_VERSION } from "./version";
export function Login({ data, refresh }) {
  const [email, N] = useState(data.accountEmail || ""),
    [password, P] = useState(""),
    [showPassword, show] = useState(false),
    [error, E] = useState(""),
    [submitting, submittingSet] = useState(false);
  return (
    <div className="entry">
      <div className="login-shell">
        <div className="login-brand" aria-label="Scoutdesk workspace">
          <div className="login-brand-top">
            <div className="login-brand-mark">
              <img src="/mark.svg" alt="" width="40" height="40" />
              <b>Scoutdesk</b>
            </div>
            <span className="login-version">VERSION {DISPLAY_VERSION}</span>
          </div>
          <div className="login-brand-copy">
            <small><i /> PRIVATE SALES WORKSPACE</small>
            <h2>Every customer conversation, in one clear view.</h2>
            <p>
              Manage leads, WhatsApp campaigns, AI replies and human handovers
              from a workspace that stays on this PC.
            </p>
          </div>
          <div className="login-feature-grid" aria-label="Workspace features">
            <div><span className="login-feature-icon wa">W</span><b>WhatsApp</b><small>Campaigns and inbox</small></div>
            <div><span className="login-feature-icon ai">✦</span><b>AI replies</b><small>Customer conversations</small></div>
            <div><span className="login-feature-icon leads">L</span><b>Lead workspace</b><small>Pipeline and follow-ups</small></div>
            <div><span className="login-feature-icon care">↗</span><b>Human handovers</b><small>Team review and care</small></div>
          </div>
          <div className="login-brand-status">
            <span />
            <div><b>Local workspace ready</b><small>Your business data stays on this computer.</small></div>
          </div>
        </div>
        <form
          className="login-card"
          onSubmit={async (e) => {
            e.preventDefault();
            if (submitting) return;
            E("");
            submittingSet(true);
            try {
              await api(data.setup ? "setup" : "login", { email, password });
              await refresh();
            } catch (submitError) {
              E(submitError.message);
            } finally {
              submittingSet(false);
            }
          }}
        >
          <div className="login-mobile-brand">
            <img src="/mark.svg" alt="" width="34" height="34" />
            <b>Scoutdesk</b>
            <span className="login-version">{DISPLAY_VERSION}</span>
          </div>
          <div className="login-heading">
            <small className="login-protected"><i /> {data.setup ? "WORKSPACE SETUP" : "PROTECTED WORKSPACE"}</small>
            <h1>{data.setup ? "Set up your workspace" : "Welcome back"}</h1>
            <p>
              {data.setup
                ? "Create the first administrator on this PC."
                : "Sign in to continue to your Scoutdesk workspace."}
            </p>
          </div>
          <div className="login-fields-panel">
            <label className="login-field">
              <span>Email address</span>
              <input
                required
                type="email"
                autoComplete="email"
                aria-label="Email address"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => N(e.target.value)}
              />
            </label>
            <label className="login-field">
              <span>Password</span>
              <div className="password-field">
                <input
                  required
                  autoComplete={data.setup ? "new-password" : "current-password"}
                  aria-label="Password"
                  placeholder="Enter your password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => P(e.target.value)}
                />
                <button
                  type="button"
                  className="password-eye"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  title={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  onClick={() => show((visible) => !visible)}
                >
                  {showPassword ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M3 3l18 18M10.6 10.7a2 2 0 002.7 2.7M9.9 4.3A10.7 10.7 0 0112 4c5.5 0 9.5 5.5 9.5 8 0 1-.7 2.4-1.8 3.7M6.3 6.3C4.2 7.8 2.5 10.1 2.5 12c0 2.5 4 8 9.5 8 1.2 0 2.3-.3 3.3-.7" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M2.5 12s4-7.5 9.5-7.5S21.5 12 21.5 12 17.5 19.5 12 19.5 2.5 12 2.5 12z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </div>
            </label>
          </div>
          {data.setup && (
            <small className="login-hint">
              Use a strong unique password with at least 12 characters.
            </small>
          )}
          {error && (
            <p className="error login-error" role="alert">
              {error}
            </p>
          )}
          <button
            className="login-submit dark"
            type="submit"
            disabled={submitting}
          >
            {submitting
              ? data.setup
                ? "Creating workspace…"
                : "Signing in…"
              : data.setup
                ? "Create super admin"
                : "Sign in"}
          </button>
          <div className="login-footer">
            <span><i /> Local session</span>
            <span>Scoutdesk Desktop</span>
          </div>
        </form>
      </div>
    </div>
  );
}
export const access = [
  "",
  "sales",
  "outreach",
  "sales",
  "sales",
  "settings",
  "assistant",
  "training",
  "sales",
  "admin",
  "trash",
  "sales",
  "sales",
  ...(window.scoutDesktop?["outreach"]:[]),"admin","sales",
];
export function Training({ app }) {
  const [draft, D] = useState(""),
    [base, B] = useState(""),
    [log, L] = useState([]),
    [text, T] = useState(""),
    [documents, setDocuments] = useState([]),
    [preview, Preview] = useState(null),
    [uploading, setUploading] = useState(false),
    [error, E] = useState(""),
    [busy, W] = useState(true);
  useEffect(() => {
    api("training", {})
      .then((r) => {
        B(r.current);
        D(r.current);
        L(r.history);
      })
      .catch((e) => E(e.message))
      .finally(() => W(false));
    api("trainingDocuments", {})
      .then((r) => setDocuments(r.documents || []))
      .catch((e) => E(e.message));
  }, []);
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [log]);
  return (
    <>
      <h1>Business training</h1>
      <p>
        Teach Scoutdesk how Zylvoo works. The AI uses each customer's recent
        conversation for context and this admin-approved knowledge for company
        facts. Customer messages never silently rewrite shared business
        knowledge.{" "}
        {app.data.cfg.AI === "Off"
          ? "AI is off. Messages become draft notes."
          : "Using " + app.data.cfg.AI}
      </p>
      <div className="studio equal">
        <section className="card box">
          <h2>Training chat</h2>
          <div className="stream" ref={ref}>
            <div className="bubble">
              What does your business offer, who buys it, and what should happen
              when someone is interested?
            </div>
            {log.map((m) => (
              <div
                key={m.id}
                className={"bubble " + (m.author === "Scoutdesk" ? "" : "mine")}
              >
                <b>{m.author}</b>
                <br />
                {m.body}
              </div>
            ))}
          </div>
          <textarea
            placeholder="Describe your business or correct a detail…"
            value={text}
            onChange={(e) => T(e.target.value)}
          />
          <Button
            disabled={busy || !text.trim()}
            className="dark"
            action={async () => {
              W(true);
              try {
                let r = await api("train", { text, draft });
                L(r.history);
                D(r.draft);
                T("");
              } finally {
                W(false);
              }
            }}
          >
            Update draft
          </Button>
        </section>
        <section className="card box">
          <h2>Review business knowledge</h2>
          <p>
            Check prices, service areas, promises and escalation rules before
            publishing. Draft edits stay here until you leave.
          </p>
          <textarea
            className="facts"
            disabled={busy}
            maxLength={4000}
            value={draft}
            onChange={(e) => D(e.target.value)}
          />
          <small>
            {draft.length} / 4000 ·{" "}
            {draft === base ? "No pending edits" : "Unpublished changes"}
          </small>
          <Button
            disabled={busy || !draft.trim() || draft === base}
            className="dark"
            action={async () => {
              let r = await api("approve", { text: draft, original: base });
              B(r.current);
              D(r.current);
              L(r.history);
              await app.finish("Business knowledge published");
            }}
          >
            Approve & publish
          </Button>
          <p className="error">{error}</p>
        </section>
      </div>
      <section className="card training-documents">
        <h2>Business documents</h2>
        {uploading && <p>Reading documents…</p>}
        {error && <p role="alert">{error}</p>}
        {preview && (
          <div className="jrPreview">
            <button onClick={() => Preview(null)} aria-label="Close preview" title="Close preview"><CloseGlyph721 name="clear" /></button>
            <h3>{preview.name}</h3>
            {preview.text}
          </div>
        )}
        <p>
          Upload PDFs or supported documents. Text is extracted locally; approve
          the document before it becomes shared AI business knowledge.
        </p>
        <input
          type="file"
          multiple
          accept=".pdf,.docx,.xlsx,.txt,.md,.csv,.zip"
          onChange={async (event) => {
            const files = [...(event.target.files || [])];
            if (!files.length) return;
            if (files.length > 4) return E("Upload up to 4 documents at once.");
            setUploading(true);
            E("");
            try {
              const attachments = await Promise.all(
                files.map(
                  (file) =>
                    new Promise((resolve, reject) => {
                      if (file.size > 4 * 1024 * 1024)
                        throw Error(file.name + " exceeds 4 MB.");
                      const reader = new FileReader();
                      reader.onload = () =>
                        resolve({
                          name: file.name,
                          data: String(reader.result).split(",")[1],
                        });
                      reader.onerror = reject;
                      reader.readAsDataURL(file);
                    }),
                ),
              );
              const r = await api("trainingUpload", { attachments });
              setDocuments(r.documents || []);
              await app.finish("Training documents uploaded");
            } catch (uploadError) {
              E(uploadError.message);
            } finally {
              setUploading(false);
              event.target.value = "";
            }
          }}
        />
        {documents.length > 0 ? (
          <div className="training-document-list">
            {documents.map((document) => (
              <div className="training-document-row" key={document.id}>
                <div>
                  <b>{document.name}</b>
                  <small>
                    {document.approved
                      ? "Approved AI knowledge"
                      : "Pending approval"}{" "}
                    · {document.textLength || 0} extracted characters
                  </small>
                </div>
                <Button
                  action={async () =>
                    Preview(await api("trainingDocument", { id: document.id }))
                  }
                >
                  Review text
                </Button>
                {!!document.approved && (
                  <Button
                    action={async () => {
                      if (
                        await ask(
                          "Remove this file from AI knowledge and sending options?",
                        )
                      )
                        setDocuments(
                          (
                            await api("trainingApproveDocument", {
                              id: document.id,
                              revoke: true,
                            })
                          ).documents,
                        );
                    }}
                  >
                    Unpublish
                  </Button>
                )}
                {!document.approved ? (
                  <Button
                    action={async () => {
                      const r = await api("trainingApproveDocument", {
                        id: document.id,
                      });
                      setDocuments(r.documents || []);
                      await app.finish("Document approved for AI knowledge");
                    }}
                  >
                    Approve
                  </Button>
                ) : (
                  <Button
                    action={async () => {
                      const file = await api("trainingDocument", {
                        id: document.id,
                      });
                      const link = document.createElement("a");
                      link.href = "data:" + file.mime + ";base64," + file.data;
                      link.download = file.name;
                      link.click();
                    }}
                  >
                    Download
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <small>No training documents uploaded.</small>
        )}
      </section>
    </>
  );
}
export function Queue({ app }) {
  const [text, T] = useState("Can we schedule a demo this week?"),
    [id, I] = useState(""),
    [thread, H] = useState(null);
  const rows = [...app.data.leads].sort(
    (a, b) =>
      (b.signal?.held || 0) - (a.signal?.held || 0) ||
      (b.signal?.score || 0) - (a.signal?.score || 0),
  );
  const [scope, S] = useState(app.focus ? "selected" : "pending"),
    [find, Q] = useState("");
  const groups = [
    ["pending", "On hold", (l) => l.signal?.held],
    ["mine", "Assigned to me", (l) => l.signal?.assigned === app.data.me.name],
    ["free", "Unassigned", (l) => l.signal?.held && !l.signal?.assigned],
    ["all", "All leads", () => true],
  ];
  if (app.focus)
    groups.unshift(["selected", "Selected lead", (l) => l.id === app.focus]);
  const visible = rows.filter(
    (l) =>
      groups.find((g) => g[0] === scope)[2](l) &&
      [l.name, l.phone, l.signal?.excerpt]
        .join(" ")
        .toLowerCase()
        .includes(find.trim().toLowerCase()),
  );
  const samples = rows.filter((l) => l.sample);
  const act = async (a, id) => {
    await api(a, { id, text });
    await app.refresh();
  };
  return (
    <>
      <h1>Human handovers</h1>
      <p>
        Review the customer’s request and assign a salesperson. AI replies stay
        paused during handover.
      </p>
      <div className="line">
        {!window.scoutDesktop && "Notification" in window && (
          <Button
            action={async () => {
              if ((await Notification.requestPermission()) !== "granted")
                throw Error("Allow notifications in the browser first");
              app.finish("Alerts enabled while Scoutdesk is open");
            }}
          >
            Enable desktop alerts
          </Button>
        )}
        <details className="practice">
          <summary>Test a handover</summary>
          <div className="line">
            {samples.length > 0 ? (
              <>
                <select
                  aria-label="Practice lead"
                  value={id}
                  onChange={(e) => I(e.target.value)}
                >
                  {samples.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
                <input value={text} onChange={(e) => T(e.target.value)} />
                <Button
                  action={() => act("simulate", Number(id || samples[0].id))}
                >
                  Simulate reply
                </Button>
              </>
            ) : (
              <small>Save a practice lead to test a handover.</small>
            )}
          </div>
        </details>
      </div>
      <div className="filters">
        {groups.map(([id, label, match]) => (
          <button key={id} aria-pressed={scope === id} onClick={() => S(id)}>
            {label} · {rows.filter(match).length}
          </button>
        ))}
        <input
          value={find}
          aria-label="Search handovers"
          placeholder="Search conversations"
          onChange={(e) => Q(e.target.value)}
        />
      </div>
      {!visible.length && (
        <div className="card quiet">
          <h2>{find ? "No matching conversations" : "Nothing in this view"}</h2>
          <button
            onClick={() => {
              S("all");
              Q("");
            }}
          >
            Show all leads
          </button>
        </div>
      )}
      {visible.map((l) => (
        <section className="card ticket" key={l.id}>
          <div className="line">
            <Face name={l.name} />
            <h2>{l.name}</h2>
            <b>{l.signal?.score || 0}/100</b>
            <strong>
              {l.signal?.held
                ? "On hold · " + (l.signal.assigned || "Unassigned")
                : l.stage}
            </strong>
          </div>
          <small>
            {l.phone} {l.signal && new Date(l.signal.at).toLocaleString()} ·{" "}
            {l.signal?.reason || "No reply recorded"}
          </small>
          <p>{l.signal?.excerpt}</p>
          <div className="line">
            <Button className="dark" action={() => act("claim", l.id)}>
              Take over
            </Button>
            {!!l.signal?.held && !!app.data.me.owner && (
              <select
                aria-label="Assign salesperson"
                value={l.signal.assigned}
                onChange={async (e) => {
                  try {
                    await api("assign", { id: l.id, target: e.target.value });
                    await app.refresh();
                  } catch (e) {
                    ask(e.message, undefined, true);
                  }
                }}
              >
                <option disabled value="">
                  Assign salesperson
                </option>
                {app.data.agents.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            )}
            {!!l.signal?.held && (
              <Button action={() => act("release", l.id)}>Release hold</Button>
            )}
            {l.phone && (
              <Button
                action={async () =>
                  H(
                    thread?.id === l.id
                      ? null
                      : {
                          id: l.id,
                          items: await api("webHistory", { id: l.id }),
                        },
                  )
                }
              >
                Conversation
              </Button>
            )}
            {l.phone &&
              !l.sample &&
              l.stage !== "Blocked" &&
              (l.waOK || l.signal?.assigned === app.data.me.name) && (
                <a
                  onClick={(e) => {
                    if (window.scoutDesktop) {
                      e.preventDefault();
                      app.go(13);
                    }
                  }}
                  href={
                    window.scoutDesktop
                      ? "#"
                      : "https://web.whatsapp.com/send?phone=" + l.phone
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Open WhatsApp ↗
                </a>
              )}
          </div>
          {thread?.id === l.id && <Memory app={app} lead={l} />}
          {thread?.id === l.id &&
            thread.items.map((m, i) => (
              <p key={i}>
                <b>{m.role}</b> {m.body}
              </p>
            ))}
        </section>
      ))}
    </>
  );
}
const blank = { name: "", email: "", password: "", enabled: true, grants: [] };
const PERMISSIONS = [
  ["sales", "Sales", "Leads, pipeline and follow-up"],
  ["outreach", "Outreach", "Includes sales and live sending"],
  ["assistant", "AI assistant", "Drafts and conversation help"],
  ["training", "Business training", "Offer, lessons and approved facts"],
  ["settings", "Settings", "Business profile and connections"],
  ["trash", "Trash", "Restore or permanently delete records"],
];

function memberInitials(name) {
  const parts = String(name || "?")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return (
    (parts.length > 1 ? parts[0][0] + parts[1][0] : (parts[0] || "?").slice(0, 2))
      .toUpperCase() || "?"
  );
}

export function Team() {
  const [rows, R] = useState([]),
    [x, X] = useState(blank),
    [err, E] = useState(""),
    [query, Q] = useState(""),
    [filter, F] = useState("all"),
    [saving, S] = useState(false),
    [formOpen, O] = useState(false);
  useEffect(() => {
    api("members", {})
      .then(R)
      .catch((e) => E(e.message));
  }, []);
  const active = rows.filter((u) => u.enabled).length;
  const staff = rows.filter((u) => !u.owner).length;
  const visible = rows.filter((u) =>
    (filter === "all" || (filter === "active" ? u.enabled : !u.enabled)) &&
    (!query || `${u.name} ${u.email || ""} ${u.grants.join(" ")}`.toLowerCase().includes(query.toLowerCase())),
  );
  return (
    <div className="ws-page ws-users">
      <header className="ws-hero">
        <div className="ws-hero-copy">
          <span className="ws-eyebrow">Workspace · Users &amp; access</span>
          <h1>Users &amp; access</h1>
          <p>
            One shared business workspace on this PC. Changing access signs that
            member out and stops active WhatsApp runs.
          </p>
        </div>
        <div className="ws-chips">
          <span className="ws-chip">
            {rows.length} {rows.length === 1 ? "member" : "members"}
          </span>
          <span className="ws-chip">{active} active</span>
          <button type="button" className="ws-add-member" onClick={() => { E(""); X({ ...blank }); O(true); }}>Add member <b>+</b></button>
        </div>
      </header>

      <div className="ws-users-grid">
        <section className="card box ws-users-list">
          <div className="ws-list-head">
            <div>
              <span className="ws-kicker">Team directory</span>
              <h2>Workspace members</h2>
            </div>
            <span className="ws-count">{staff} staff · {rows.some((u) => u.owner) ? 1 : 0} owner</span>
          </div>
          <div className="ws-users-toolbar">
            <label className="ws-users-search"><span className="sr-only">Search members</span><input aria-label="Search members" placeholder="Search by email or access" value={query} onChange={(e) => Q(e.target.value)} /></label>
            <div className="ws-filter-tabs" aria-label="Filter members">
              {[["all", "All"], ["active", "Active"], ["disabled", "Disabled"]].map(([key, label]) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => F(key)}>{label}<span>{key === "all" ? rows.length : key === "active" ? active : rows.length - active}</span></button>)}
            </div>
          </div>
          {err && (
            <p className="ws-alert" role="alert">
              {err}
            </p>
          )}
          {visible.map((u) => (
            <article className="ws-member" key={u.name}>
              <span className={`ws-avatar${u.owner ? " is-owner" : ""}`}>
                {memberInitials(u.name)}
              </span>
              <div className="ws-member-info">
                <div className="ws-member-top">
                  <b>{u.name}</b>
                  <span
                    className={`ws-role ${
                      u.owner
                        ? "is-owner"
                        : u.enabled
                          ? "is-active"
                          : "is-disabled"
                    }`}
                  >
                    {u.owner ? "Super admin" : u.enabled ? "Active" : "Disabled"}
                  </span>
                </div>
                <div className="ws-member-badges">
                  {u.email ? <span className="ws-grant is-muted">{u.email}</span> : null}
                  {u.owner ? (
                    <span className="ws-grant is-owner">
                      Full workspace control
                    </span>
                  ) : u.enabled && u.grants.length ? (
                    u.grants.map((g) => (
                      <span className="ws-grant" key={g}>
                        {g}
                      </span>
                    ))
                  ) : (
                    <span className="ws-grant is-muted">
                      {u.enabled ? "No modules" : "Disabled"}
                    </span>
                  )}
                </div>
              </div>
              {!u.owner && (
                <button
                  type="button"
                  className="ws-edit-btn"
                  onClick={() => { E(""); X({ ...u, edit: true, password: "" }); O(true); }}
                >
                  Edit access
                </button>
              )}
            </article>
          ))}
          {!visible.length && !err && (
            <p className="ws-empty">{rows.length ? "No members match this search." : "No workspace members loaded yet."}</p>
          )}
        </section>

        {formOpen ? <section className="card box ws-user-form" aria-label={x.edit ? "Edit member access" : "Add workspace member"}>
          <div className="ws-form-head">
            <div>
              <span className="ws-kicker">
                {x.edit ? "Editing access" : "New staff account"}
              </span>
              <h2>{x.edit ? "Edit member" : "Create user"}</h2>
            </div>
            {x.edit && <span className="ws-role is-owner">{x.email || x.name}</span>}
          </div>
          <p className="ws-form-note">
            {x.edit
              ? "Leave the password blank to keep the current one."
              : "Use an email address and a strong password with at least 12 characters."}
          </p>
          <label className="ws-field">
            <span>Email address</span>
            <input
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={x.email || ""}
              onChange={(e) => X({ ...x, email: e.target.value })}
            />
          </label>
          <label className="ws-field">
            <span>Password</span>
            <input
              type="password"
              placeholder={
                x.edit
                  ? "New password or leave blank"
                  : "Password · at least 12 characters"
              }
              value={x.password}
              onChange={(e) => X({ ...x, password: e.target.value })}
            />
          </label>
          <div className="ws-field">
            <span>Module access</span>
            <div className="ws-perm-grid">
              {PERMISSIONS.map(([g, label, hint]) => (
                <label
                  key={g}
                  className={`ws-perm${x.grants.includes(g) ? " is-checked" : ""}`}
                  title={hint}
                >
                  <input
                    type="checkbox"
                    checked={x.grants.includes(g)}
                    onChange={(e) =>
                      X({
                        ...x,
                        grants: e.target.checked
                          ? [...x.grants, g]
                          : x.grants.filter((a) => a !== g),
                      })
                    }
                  />
                  <span>
                    <b>{label}</b>
                    <small>{hint}</small>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <label className="ws-toggle">
            <input
              type="checkbox"
              checked={!!x.enabled}
              onChange={(e) => X({ ...x, enabled: e.target.checked })}
            />
            <span>
              <b>Account enabled</b>
              <small>Allow this member to sign in on this PC.</small>
            </span>
          </label>
          <div className="ws-form-actions">
            <Button
              className="dark"
              disabled={saving}
              action={async () => {
                S(true); E("");
                try { R(await api("member", x)); X({ ...blank }); O(false); }
                catch (error) { E(error.message || "Could not save this member."); }
                finally { S(false); }
              }}
            >
              {saving ? "Saving…" : x.edit ? "Save access" : "Create member"}
            </Button>
            <button type="button" className="ws-clear" onClick={() => { X({ ...blank }); E(""); O(false); }}>
              Cancel
            </button>
            {err && <p className="error" role="alert">{err}</p>}
          </div>
        </section> : <aside className="ws-user-prompt"><span className="ws-user-prompt-icon">＋</span><h2>Manage workspace access</h2><p>Select a member to edit their access, or add a member when you’re ready.</p><button type="button" onClick={() => X({ ...blank })}>Add a workspace member</button></aside>}
      </div>
    </div>
  );
}
