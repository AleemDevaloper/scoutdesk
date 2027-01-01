import { Icon as CloseGlyph721 } from "./ui";
import { CustomerAvatar, NotificationToast } from "./components/DesignSystem";
import { BootLoader, ErrorBoundary, ErrorPage } from "./components/ErrorPages";
import { Control, Theme } from "./Control";
import {Learning} from "./Learning"
import {Alerts} from './Upgrade'
import { Workspace } from "./Workspace";
import { Journal } from "./Journal";
import { Growth } from "./Growth";
import { Login, Training, Queue, Team, access } from "./Studio";
import React, { useState, useEffect, useRef } from "react";
import { DISPLAY_VERSION } from "./version";
import { createRoot } from "react-dom/client";
import { Home, paths, Glyph } from "./Home";
import { api, pages } from "./lib";
import { Button } from "./ui";
import { WebDialog } from "./WhatsApp";
import { Contacts, EditLead, Compose } from "./Contacts";
import { Assistant } from "./Assistant";
import { Settings } from "./Settings";
import { Trash } from "./Trash";

const pageIcons = [
  paths[0],
  paths[2],
  paths[3],
  paths[4],
  paths[5],
  paths[6],
  paths[7],
  paths[9],
  paths[10],
  paths[11],
  paths[12],
  "M3 4h18v17H3zM3 10h18M8 2v5M16 2v5M7 15l3 3 6-6",
  "M3 3h18v14H9l-6 4zM7 8h10M7 12h6",
  paths[3],
];

function LicenceBanner({ initial }) {
  const [license, setLicense] = useState(initial || null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  useEffect(() => {
    setLicense(initial || null);
  }, [initial]);
  useEffect(() => {
    const bridge = window.scoutDesktop?.license;
    if (!bridge?.onChange) return;
    return bridge.onChange((next) => {
      setLicense(next);
      setNote("");
    });
  }, []);
  if (!license?.managed) return null;
  const restricted = license.readOnly || license.mode !== "full";
  const grace = !restricted && license.leaseState === "offline_grace";
  if (!restricted && !grace) return null;
  const bridge = window.scoutDesktop?.license;
  const when = (value) => {
    if (!value) return "—";
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
  };
  async function validate() {
    if (!bridge?.validate) return;
    setBusy(true);
    setNote("");
    try {
      const next = await bridge.validate();
      if (next) setLicense(next);
      if (next && next.mode === "full") setNote("Licence validated.");
    } catch (e) {
      setNote(e.message || "Licence validation is unavailable.");
    } finally {
      setBusy(false);
    }
  }
  const btn = {
    padding: "6px 12px",
    borderRadius: 9,
    border: "1px solid rgba(255,255,255,.35)",
    background: "rgba(255,255,255,.12)",
    color: "#fff",
    fontWeight: 700,
    fontSize: 12.5,
    cursor: "pointer",
  };
  return (
    <div
      role="status"
      style={{
        position: "fixed",
        top: 10,
        left: "50%",
        transform: "translateX(-50%)",
        zIndex: 3000,
        width: "min(920px, calc(100% - 24px))",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: 10,
        padding: "10px 14px",
        borderRadius: 14,
        border: "1px solid " + (restricted ? "rgba(248,113,113,.6)" : "rgba(251,191,36,.6)"),
        background: restricted ? "#3b1218" : "#3a2a0b",
        color: "#fff",
        boxShadow: "0 18px 40px -18px rgba(0,0,0,.55)",
        fontSize: 13,
        lineHeight: 1.45,
      }}
    >
      <strong>{restricted ? "Restricted mode · read-only" : "Offline grace"}</strong>
      <span style={{ flex: "1 1 320px" }}>
        {restricted ? (
          <>
            {license.reason || "Your licence could not be validated."} Your local records are safe and can
            still be exported. Renew or reconnect to make changes.
          </>
        ) : (
          <>
            Scoutdesk cannot reach the licence service. Entitled features keep working offline until{" "}
            <b>{when(license.offlineUntil)}</b>.
          </>
        )}
        {license.clockRollbackDetected
          ? " Windows clock rollback was detected — correct the date and time, then validate."
          : ""}
        {note ? " · " + note : ""}
      </span>
      <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {bridge?.validate && (
          <button type="button" onClick={validate} disabled={busy} style={btn}>
            {busy ? "Validating…" : "Validate now"}
          </button>
        )}
        {bridge?.openPortal && (
          <button type="button" onClick={() => bridge.openPortal()} style={btn}>
            Renew / manage plan
          </button>
        )}
        {bridge?.openActivation && (
          <button type="button" onClick={() => bridge.openActivation()} style={btn}>
            Licence details
          </button>
        )}
      </span>
    </div>
  );
}
function LicenceCountdown({ license }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  if (!window.scoutDesktop || !license?.managed) return null;
  const raw = license.licenseExpiresAt || license.expiresAt;
  if (!raw) return null;
  const expiry = Date.parse(raw);
  if (!Number.isFinite(expiry)) return null;
  const remaining = expiry - now;
  const label = remaining <= 0
    ? "Expired"
    : remaining < 24 * 60 * 60 * 1000
      ? `${Math.max(1, Math.ceil(remaining / 3_600_000))}h left`
      : `${Math.ceil(remaining / 86_400_000)}d left`;
  const urgent = remaining <= 7 * 86_400_000;
  return (
    <span
      className={`sd-license-countdown${urgent ? " is-urgent" : ""}`}
      title={`Licence expires ${new Date(expiry).toLocaleString()}`}
      aria-label={`Licence ${label}`}
    >
      <span aria-hidden="true">◷</span> Licence · {label}
    </span>
  );
}
const EVENT_KINDS = [
  [/access|member|user|sign|login/i, "Access"],
  [/licen[cs]e|lease|plan|subscription|billing/i, "Licence"],
  [/settings|profile|training|lesson|document/i, "Settings"],
  [/campaign|message|whatsapp|reply|send|inbox/i, "Outreach"],
  [/backup|restore|export|import|data/i, "Data"],
  [/lead|stage|claim|assign|hold/i, "Leads"],
];
function eventKind(entry) {
  const text = String(entry || "");
  for (const [pattern, label] of EVENT_KINDS)
    if (pattern.test(text)) return label;
  return "Event";
}
function ActivityEvent({ entry, at }) {
  const date = new Date(at);
  return (
    <div className="ws-event">
      <span className="ws-event-dot" aria-hidden="true" />
      <div className="ws-event-body">
        <p className="ws-event-title">{entry}</p>
        <div className="ws-event-meta">
          <span className="ws-event-kind">{eventKind(entry)}</span>
          <span>{Number.isNaN(date.getTime()) ? "" : date.toLocaleString()}</span>
        </div>
      </div>
    </div>
  );
}
function Activity({ items }) {
  return (
    <section className="card pad ws-mini-activity">
      <div className="ws-list-head">
        <div>
          <span className="ws-kicker">Audit trail</span>
          <h2>Recent activity</h2>
        </div>
        <span className="ws-count">Last {Math.min(items.length, 4)} events</span>
      </div>
      {items.length ? (
        <div className="ws-timeline is-compact">
          {items.map((e, i) => (
            <ActivityEvent key={i} entry={e.entry} at={e.at} />
          ))}
        </div>
      ) : (
        <p className="ws-empty">Your first action will appear here.</p>
      )}
    </section>
  );
}
function ActivityPage({ items }) {
  const [query, setQuery] = useState("");
  const [range, setRange] = useState("all");
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const rows = items.map((e, index) => ({
    ...e,
    index,
    time: new Date(e.at).getTime(),
  }));
  const q = query.trim().toLowerCase();
  const filtered = rows.filter((e) => {
    const inRange =
      range === "all"
        ? true
        : range === "today"
          ? e.time >= todayStart.getTime()
          : e.time >= weekAgo;
    return inRange && (!q || String(e.entry || "").toLowerCase().includes(q));
  });
  const todayCount = rows.filter((e) => e.time >= todayStart.getTime()).length;
  const weekCount = rows.filter((e) => e.time >= weekAgo).length;
  return (
    <div className="ws-page ws-activity-page">
      <header className="ws-hero">
        <div className="ws-hero-copy">
          <span className="ws-eyebrow">Workspace · Activity</span>
          <h1>Activity</h1>
          <p>Latest 100 events. Provider acceptance does not confirm delivery.</p>
        </div>
        <div className="ws-chips">
          <span className="ws-chip is-version">Version {DISPLAY_VERSION}</span>
          <span className="ws-chip">{items.length} events</span>
          <span className="ws-chip is-accent">Local audit trail</span>
        </div>
      </header>

      <div className="ws-activity-stats">
        <div className="ws-stat">
          <span>Events recorded</span>
          <b>{items.length}</b>
        </div>
        <div className="ws-stat">
          <span>Today</span>
          <b>{todayCount}</b>
        </div>
        <div className="ws-stat">
          <span>Last 7 days</span>
          <b>{weekCount}</b>
        </div>
      </div>

      <section className="card ws-activity-card">
        <div className="ws-toolbar">
          <input
            className="ws-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search activity"
            aria-label="Search activity"
          />
          <div className="ws-filters" role="group" aria-label="Filter activity by date">
            {[
              ["all", "All"],
              ["today", "Today"],
              ["week", "7 days"],
            ].map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={`ws-filter${range === value ? " is-active" : ""}`}
                aria-pressed={range === value}
                onClick={() => setRange(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {filtered.length ? (
          <div className="ws-timeline">
            {filtered.map((e) => (
              <ActivityEvent key={e.index} entry={e.entry} at={e.at} />
            ))}
          </div>
        ) : (
          <p className="ws-empty">
            {items.length
              ? "No activity matches this view."
              : "Your first action will appear here."}
          </p>
        )}
      </section>
    </div>
  );
}
function Connections({ app, short = false }) {
  const { cfg } = app.data;
  return (
    <section className="card">
      <div className="flex">
        <h2>Connections</h2>
        {short && app.can("settings") && (
          <button onClick={() => app.go(5)}>Setup</button>
        )}
      </div>
      {["AI", "Search", "Email", "WhatsApp"].map((k) => (
        <div className="line" key={k}>
          <div>{k}</div>
          <span
            className={
              "badge " +
              (["Off", "URLs only", "Manual"].includes(cfg[k]) ? "warn" : "")
            }
          >
            {cfg[k]}
          </span>
        </div>
      ))}
      {!short && (
        <>
          <p>Sender · {cfg.sender}</p>
          <small>API · {app.data.backend || "Node.js"}</small>
        </>
      )}
    </section>
  );
}
function Overview({ app }) {
  return (
    <>
      <Home app={app} />
      {app.can("sales") && (
        <>
          <div className="grid below">
            <Contacts app={app} overview />
            <Connections app={app} short />
          </div>
          <Activity items={app.data.history.slice(0, 4)} />
        </>
      )}
    </>
  );
}
function App() {
  const [data, update] = useState(null),
    [page, setPage] = useState(0),
    [focus, F] = useState(""),
    [dialog, setDialog] = useState(null),
    [msg, note] = useState(""),
    [failure, fail] = useState("");
  const seq = useRef(0),
    seen = useRef(new Set()),
    [query, Q] = useState("");
  const [menu, M] = useState(false),
    [plain, P] = useState(() => localStorage.getItem("scoutLabels") === "yes"),
    [sidebarCollapsed, setSidebarCollapsed] = useState(
      () => localStorage.getItem("scoutSidebar") === "collapsed",
    );
  useEffect(() => {
    document.body.classList.toggle("sidebarCollapsed", sidebarCollapsed);
    localStorage.setItem(
      "scoutSidebar",
      sidebarCollapsed ? "collapsed" : "expanded",
    );
  }, [sidebarCollapsed]);
  useEffect(() => {
    document.body.classList.toggle("labelsOnly", plain);
    localStorage.setItem("scoutLabels", plain ? "yes" : "no");
  }, [plain]);
  useEffect(() => {
    if (menu) document.querySelector(".findtab")?.focus();
  }, [menu]);
  function go(n, f = "") {
    if (n === 3) n = 0;
    M(false);
    F(f);
    setPage(n);
    Q("");
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    document
      .querySelector("nav .active")
      ?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [page]);
  useEffect(() => {
    function handler(e) {
      if (e.key === "Escape") {
        M(false);
        Q("");
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        window.innerWidth > 900 &&
        !document.querySelector("dialog[open]")
      ) {
        e.preventDefault();
        document.querySelector(".findtab")?.focus();
      }
    }
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth > 900) M(false);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  const can = (g) => !g || data?.me?.owner || data?.me?.grants.includes(g);
  const held =
    data?.leads?.filter(
      (l) =>
        l.signal?.held &&
        (!l.signal.assigned || l.signal.assigned === data.me.name),
    ) || [];
  useEffect(() => {
    if (data?.due && !seen.current.has("due" + data.due)) {
      seen.current.add("due" + data.due);
      if(window.scoutDesktop?.alerts)window.scoutDesktop.alerts('due').catch(()=>{})
      else if (!window.scoutDesktop && "Notification" in window && Notification.permission === "granted")
        try {
          new Notification("Scoutdesk · Follow-ups due", {
            body: "Open Sales desk to review " + data.due + " reminder(s).",
          });
        } catch {}
      note(data.due + " follow-up(s) due in Sales desk");
    }
    if (!data?.due)
      for (const key of seen.current)
        if (key.startsWith("due")) seen.current.delete(key);
    for (let l of held) {
      let k = l.id + "-" + l.signal.at;
      if (!seen.current.has(k)) {
        seen.current.add(k);
        if(window.scoutDesktop?.alerts)window.scoutDesktop.alerts('handover').catch(()=>{})
        else if(!window.scoutDesktop && "Notification" in window && Notification.permission === "granted")
          try {
            new Notification("Scoutdesk · " + l.name, {
              body: l.signal.reason,
            });
          } catch {}
      }
    }
  }, [data]);

  async function refresh() {
    const id = ++seq.current;
    try {
      const r = await api("state");
      if (seq.current === id) {
        if (r.login) {
          go(0);
          setDialog(null);
          Q("");
        }
        update(r);
        fail("");
      }
    } catch (e) {
      if (e.status === 401) {
        try {
          const current = await api("state");
          if (seq.current === id) {
            if (current.login) {
              go(0);
              setDialog(null);
              Q("");
            }
            update(current);
            fail("");
          }
        } catch (stateError) {
          if (seq.current === id) fail(stateError.message);
        }
      } else {
        fail(e.message);
      }
    }
  }
  const close = () => setDialog(null);
  const app = {
    can,
    data,
    page,
    go,
    refresh,
    close,
    focus,
    shotId: seq.current,
    show: (type, lead = {}, extra) => setDialog({ type, lead, extra }),
    finish: async (m) => {
      close();
      note(m);
      await refresh();
    },
  };
  useEffect(() => {
    refresh();
  }, [page]);
  useEffect(() => {
    if (data?.me) {
      const timer = setTimeout(refresh, data?.job?.running ? 1100 : 4500);
      return () => clearTimeout(timer);
    }
  }, [data, page]);
  useEffect(() => {
    if (msg) {
      const timer = setTimeout(() => note(""), 4000);
      return () => clearTimeout(timer);
    }
  }, [msg]);
  if (!data)
    return failure ? (
      <main className="sd-error-shell">
        <ErrorPage kind="offline" onRetry={refresh} />
      </main>
    ) : (
      <BootLoader message="Connecting to your local sales workspace…" />
    );
  if (data.login) return <Login data={data} refresh={refresh} />;
  return (
    <>
      <Alerts/>
      <LicenceBanner initial={data.license} />
      {menu && (
        <button
          aria-label="Close navigation"
          className="scrim"
          onClick={() => M(false)}
        />
      )}
      <aside
        className={
          (menu ? "expanded " : "") +
          (sidebarCollapsed ? "collapsed" : "")
        }
        id="navigation"
      >
        <h2>
          <img src="/mark.svg" alt="" width="34" height="34" />
          <span className="brandText">
            Scoutdesk <small className="version61">{DISPLAY_VERSION}</small>
          </span>
          <button
            type="button"
            className="sidebarToggle"
            aria-expanded={!sidebarCollapsed}
            aria-controls="navigation"
            aria-label={
              sidebarCollapsed ? "Expand left sidebar" : "Shrink left sidebar"
            }
            title={
              sidebarCollapsed ? "Expand left sidebar" : "Shrink left sidebar"
            }
            onClick={() => setSidebarCollapsed((value) => !value)}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {sidebarCollapsed ? (
                <path d="M9 18l6-6-6-6" />
              ) : (
                <path d="M15 18l-6-6 6-6" />
              )}
            </svg>
          </button>
          <button className="mob" onClick={() => M(false)} aria-label="Close" title="Close"><CloseGlyph721 name="clear" /></button>
        </h2>
        <input
          className="findtab"
          placeholder="Search tabs     Ctrl K"
          aria-label="Search navigation"
          onKeyDown={(e) => {
            if (e.key === "Escape") Q("");
            if (e.key === "Enter") {
              let i = pages.findIndex(
                (p, i) =>
                  i !== 3 &&
                  can(access[i]) &&
                  p.toLowerCase().includes(query.toLowerCase()),
              );
              if (i >= 0) go(i);
            }
          }}
          value={query}
          onChange={(e) => Q(e.target.value)}
        />
        <nav>
          {[
            [
              "Workspace",
              [0, pages.length-1, ...(window.scoutDesktop ? [13] : []), 1, 2, 12, 8, 11, 4],
            ],
            ["Tools", [6, 7, pages.length-2]],
            ["Admin & security", [5, 9, 10]],
          ].map(([group, ids]) => {
            const allowed = ids.filter(
              (i) =>
                can(access[i]) &&
                pages[i].toLowerCase().includes(query.toLowerCase()),
            );
            return allowed.length ? (
              <React.Fragment key={group}>
                <label>{group}</label>
                {allowed.map((i) => {
                  let p = pages[i];
                  return (
                    <button
                      key={p}
                      title={p}
                      aria-label={p}
                      aria-current={page === i ? "page" : undefined}
                      className={page === i ? "active" : ""}
                      onClick={() => go(i)}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path
                          d={
                            i === pages.length-1
                              ? "M3 12h4l3-8 4 16 3-8h4"
                              : i === pages.length-2
                                ? "M4 5Q8 3 12 6Q16 3 20 5V19Q16 17 12 20Q8 17 4 19ZM12 6V20"
                                : pageIcons[i] || paths[0]
                          }
                        />
                      </svg>
                      <span className="navItemLabel">{p}</span>
                      {i === 11 && data.due > 0
                        ? " · " + data.due + " due"
                        : ""}
                    </button>
                  );
                })}
              </React.Fragment>
            ) : null;
          })}
          {query &&
            !pages.some(
              (p, i) =>
                i !== 3 &&
                can(access[i]) && p.toLowerCase().includes(query.toLowerCase()),
            ) && <button onClick={() => Q("")}>No results · Clear</button>}
        </nav>
        <footer className="sd-sidebar-footer">
          <div className="sd-user-card">
            <CustomerAvatar name={data.me.name} size="sm" />
            <div className="sd-user-meta">
              <strong>{data.me.name}</strong>
              <span>{data.me.owner ? "Super admin" : "Team member"}</span>
            </div>
          </div>
          <div className="sd-footer-status">
            <span>
              <span className="sd-live-dot" aria-hidden="true" />
              {data.backend || "Node.js"} · Local
            </span>
            <button
              className="toggleIcons"
              aria-pressed={plain}
              onClick={() => P(!plain)}
              style={{ minHeight: 26, padding: "2px 8px", fontSize: 10.5 }}
            >
              {plain ? "Icons" : "Text"}
            </button>
          </div>
        </footer>
      </aside>
      <main inert={menu && window.innerWidth <= 900}>
        <header>
          <button
            className="mob"
            aria-controls="navigation"
            aria-expanded={menu}
            onClick={() => M(true)}
          >
            <Glyph n={15} />
            Menu
          </button>
          <span className="trail">
            Workspace &nbsp; / &nbsp; <b>{pages[page]}</b>
          </span>
          {page === 2 && (
            <b className="dailyLimitHeader">First-contact limit today</b>
          )}
          <LicenceCountdown license={data.license} />
          <div className="line"><Theme/>
            {can("sales") && (
              <>
                <button onClick={() => go(8)}>
                  <Glyph n={13} /> Alerts · {held.length}
                </button>
                <button className="dark" onClick={() => app.show("lead")}>
                  <Glyph n={17} />
                  Add lead
                </button>
              </>
            )}
            <Button
              action={async () => {
                M(false);
                await api("logout", {});
                await refresh();
              }}
            >
              <Glyph n={21} />
              Sign out
            </Button>
          </div>
        </header>
        <article className={"page" + page}>
          {failure && (
            <p className="error">
              {failure} <button onClick={refresh}>Retry</button>
            </p>
          )}
          {!can(access[page]) ? (
            <ErrorPage
              kind="restricted"
              onHome={() => go(0)}
            />
          ) : page===pages.length-1 ? <Control app={app}/> : page===pages.length-2 ? <Learning app={app}/> : page === 13 ? (
            <Workspace app={app} blocked={!!(menu || dialog)} />
          ) : page === 12 ? (
            <Journal app={app} />
          ) : page === 11 ? (
            <Growth app={app} />
          ) : page === 7 ? (
            <Training app={app} />
          ) : page === 8 ? (
            <Queue key={focus} app={app} />
          ) : page === 9 ? (
            <Team />
          ) : page === 10 ? (
            <Trash app={app} />
          ) : page === 0 ? (
            <Overview app={app} />
          ) : page > 0 && page < 4 ? (
            <Contacts key={page + "-" + focus} app={app} />
          ) : page === 4 ? (
            <ActivityPage items={data.history} />
          ) : page === 6 ? (
            <Assistant app={app} />
          ) : (
            <Settings app={app} />
          )}
        </article>
      </main>
      {can("assistant") && page !== 6 && page !== 13 && !menu && !dialog && (
        <button
          className="sdFloat"
          aria-label="Open AI assistant"
          title="Open AI assistant"
          onClick={() => go(6)}
        >
          <img src="/spark.svg" alt="" />
        </button>
      )}
      {dialog &&
        (dialog.type === "lead" ? (
          <EditLead app={app} {...dialog} />
        ) : ["email", "wa"].includes(dialog.type) ? (
          <Compose app={app} channel={dialog.type} lead={dialog.lead} />
        ) : (
          <WebDialog app={app} {...dialog} />
        ))}
      <NotificationToast message={msg} />
    </>
  );
}
createRoot(document.getElementById("root")).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
