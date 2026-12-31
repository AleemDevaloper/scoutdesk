import { Outcomes } from "./Monitor";
import {
  CustomerAvatar,
  EmptyState,
  MetricCard,
  StatusIndicator,
} from "./components/DesignSystem";
import React from "react";

export const paths = [
  "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  "M3 21v-2a6 5 0 0 1 12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M18 8v6 M15 11h6",
  "M4 17a9 9 0 1 1 4 3l-6 2z M8 8q1 6 8 8",
  "M2 4h20v16H2z M2 5l10 8 10-8",
  "M2 12h5l3-8 4 16 3-8h5",
  "M3 7h5m4 0h9M3 17h9m4 0h5M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M16 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  "M10 3Q10 11 2 12Q10 13 10 21Q11 13 18 12Q11 11 10 3M19 2v6M16 5h6",
  "M3 4h18v16H3z M3 9h18 M6 6.5h.1 M9 6.5h.1 M12 12l5 3-5 2z",
  "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  "M4 15v-3a8 8 0 0 1 16 0v5q0 4-7 4M4 12h3v6H4q-2 0-2-3t2-3M20 12h-3v6h3q2 0 2-3t-2-3",
  "M12 2l8 3v6q0 7-8 11-8-4-8-11V5z M8 12l3 3 5-6",
  "M3 6h18M9 6V3h6v3M5 7l1 14h12l1-14M10 10v7m4-7v7",
  "M4 17h16l-2-3V9a6 6 0 0 0-12 0v5zM10 20q2 3 4 0",
  "M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M9 15l2 2 4-4",
  "M3 6h18M3 12h18M3 18h18",
  "M5 5l14 14M5 19L19 5",
  "M12 5v14M5 12h14",
  "M3 17v4h4l13-13-4-4zM13 7l4 4",
  "M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5",
  "M12 16V4m-5 5 5-5 5 5M3 15v5h18v-5",
  "M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5",
  "M6 8l6 6 6-6",
];
export function Glyph({ n }) {
  return (
    <svg
      className="glyph"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[n]} />
    </svg>
  );
}
export function Face({ name }) {
  return (
    <span className={"face tone" + (name.charCodeAt(0) % 4)} aria-hidden="true">
      {name
        .split(/\s+/)
        .slice(0, 2)
        .map((x) => x[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}
function InboxSummary({ app }) {
  const { pulse: p = {}, replySetup: missing = [], cfg } = app.data;
  const age = p.lastCheck
    ? Math.max(0, Math.floor((Date.now() - p.lastCheck) / 1000))
    : null;
  const stale = p.listening && age !== null && age > 75;
  const title = missing.length
    ? "Complete AI setup"
    : stale
      ? "Check your connection"
      : p.listening
        ? "Listening for customers"
        : p.armed
          ? "Waiting for WhatsApp"
          : "AI inbox is off";
  const fmt = (v) =>
    v
      ? new Date(v).toLocaleString(undefined, {
          ...(new Date(v).toDateString() === new Date().toDateString()
            ? {}
            : { month: "short", day: "numeric" }),
          hour: "2-digit",
          minute: "2-digit",
        })
      : "No record";
  const destination =
    missing.length && app.can("settings") ? 5 : app.can("outreach") ? 2 : 12;
  return (
    <section className="signal61">
      <div className="signalMain">
        <div className="signalMark">
          <Glyph n={3} />
        </div>
        <div>
          <small>WHATSAPP / {cfg.AI} </small>
          <h2>{title}</h2>
          <p>
            {p.warning ||
              (missing.length
                ? "Required · " + missing.join(", ")
                : p.listening
                  ? "Last scan " +
                    (age === null ? "pending" : age + "s ago") +
                    " · " +
                    (p.observer ? "Live monitoring" : "Periodic scans")
                  : "Manage automatic replies and test the connection.")}
          </p>
        </div>
      </div>
      <div className="signalStats">
        {[
          ["Last incoming", fmt(p.lastInbound)],
          ["Last AI reply", fmt(p.lastAnswer)],
          ["Pending chats", p.pending || 0],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <button onClick={() => app.go(destination)}>
        {destination === 5
          ? "Finish setup"
          : destination === 2
            ? "Check inbox"
            : "Conversations"}{" "}
        <span aria-hidden="true">→</span>
      </button>
    </section>
  );
}
export function Home({ app }) {
  const { data: d, go, can } = app,
    L = d.leads,
    pending = L.filter((l) => l.signal?.held),
    hot = L.filter(
      (l) =>
        l.signal?.score >= 81 &&
        !["Blocked", "Lost", "Converted"].includes(l.stage),
    ),
    p = d.pulse || {};
  const priority = pending.sort(
    (a, b) =>
      Number(!!a.signal.assigned) - Number(!!b.signal.assigned) ||
      b.signal.at - a.signal.at,
  );
  const groups = [
    { label: "New / drafted", stages: ["New", "Drafted"], match: (l) => ["New", "Drafted"].includes(l.stage) && !l.uncertainOpening },
    { label: "Needs send review", stages: [], match: (l) => !!l.uncertainOpening, review: true },
    { label: "Messaged / contacted", stages: ["Contacted"], match: (l) => l.stage === "Contacted" },
    { label: "In conversation", stages: ["Replied", "Qualified", "Demo Requested"], match: (l) => ["Replied", "Qualified", "Demo Requested"].includes(l.stage) },
    { label: "Booked", stages: ["Booked"], match: (l) => l.stage === "Booked" },
    { label: "Converted", stages: ["Converted"], match: (l) => l.stage === "Converted" },
    { label: "Closed", stages: ["Lost", "Blocked"], match: (l) => ["Lost", "Blocked"].includes(l.stage) },
  ].map((group) => ({
    ...group,
    count: L.filter(group.match).length,
  }));
  const qualified = L.filter((l) =>
    ["Qualified", "Demo Requested", "Booked", "Converted"].includes(l.stage),
  );
  const activeChats = L.filter((l) =>
    ["Replied", "Qualified", "Demo Requested"].includes(l.stage),
  );
  const booked = L.filter((l) => l.stage === "Booked");
  const converted = L.filter((l) => l.stage === "Converted");
  const conversionRate = L.length
    ? ((converted.length / L.length) * 100).toFixed(1) + "%"
    : "0%";
  const totalAiReplies =
    p.week?.reduce((sum, w) => sum + (Number(w.replies) || 0), 0) ??
    p.replies ??
    0;
  return (
    <div className="home">
      <div className="heading">
        <div>
          <h1>Sales overview</h1>
          <p>
            {new Date().toLocaleDateString("en-GB", {
              weekday: "long",
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </p>
        </div>
        <div className="actions">
          <StatusIndicator
            state={
              p.listening
                ? "Listening"
                : p.armed
                  ? "Waiting"
                  : d.replySetup?.length
                    ? "Paused"
                    : "Idle"
            }
            label={
              p.listening
                ? "AI Agent · Listening"
                : p.armed
                  ? "AI Agent · Waiting"
                  : "AI Agent · Idle"
            }
            pulse={!!p.listening}
          />
          {can("outreach") && (
            <button
              className="dark"
              onClick={() => go(window.scoutDesktop ? 13 : 2)}
            >
              <Glyph n={3} />
              Open inbox
            </button>
          )}
        </div>
      </div>
      {can("sales") && (
        <>
          <InboxSummary app={app} />
          <div className="sd-kpi-grid" aria-label="Key sales metrics">
            <MetricCard
              label="Total leads"
              value={L.length}
              hint={hot.length + " high-intent"}
              tone="blue"
              icon={<Glyph n={2} />}
              onClick={() => go(1, "")}
            />
            <MetricCard
              label="Qualified leads"
              value={qualified.length}
              hint={activeChats.length + " active conversations"}
              tone="violet"
              icon={<Glyph n={5} />}
              onClick={() => go(1, "Qualified|Demo Requested|Booked|Converted")}
            />
            <MetricCard
              label="Active conversations"
              value={activeChats.length}
              hint={(p.received || 0) + " incoming today"}
              tone="cyan"
              icon={<Glyph n={3} />}
              onClick={() => go(12)}
            />
            <MetricCard
              label="AI responses"
              value={totalAiReplies}
              hint={(p.replies || 0) + " sent today · 7d total"}
              tone="cyan"
              icon={<Glyph n={7} />}
              onClick={() => go(11)}
            />
            <MetricCard
              label="Bookings"
              value={booked.length}
              hint="Scheduled demos / calls"
              tone="success"
              icon={<Glyph n={14} />}
              onClick={() => go(1, "Booked")}
            />
            <MetricCard
              label="Converted sales"
              value={converted.length}
              hint="Closed won leads"
              tone="success"
              icon={<Glyph n={11} />}
              onClick={() => go(1, "Converted")}
            />
            <MetricCard
              label="Conversion rate"
              value={conversionRate}
              hint={converted.length + " of " + L.length + " leads"}
              tone="violet"
              icon={<Glyph n={6} />}
              onClick={() => go(1, "Converted")}
            />
            <MetricCard
              label="Pending handovers"
              value={pending.length}
              hint={pending.length ? "Human review required" : "All clear"}
              tone={pending.length ? "warning" : "success"}
              icon={<Glyph n={10} />}
              onClick={() => go(8)}
            />
          </div>
          <div className="board">
            <section className="card priorities">
              <div className="cap">
                <h2>Handover queue</h2>
                <button onClick={() => go(8)}>View all</button>
              </div>
              {!priority.length && (
                <EmptyState
                  icon={<Glyph n={10} />}
                  title="No pending handovers"
                  description="Requests for a demo, a quote, or a human agent will appear here."
                />
              )}
              {priority.slice(0, 4).map((l) => (
                <button
                  className="priority"
                  key={l.id}
                  onClick={() => go(8, l.id)}
                >
                  <CustomerAvatar name={l.name} size="md" />
                  <span>
                    <b>{l.name}</b>
                    <small>{l.signal.excerpt || l.signal.reason}</small>
                  </span>
                  <span className="assignee">
                    {l.signal.assigned || "Unassigned"}
                  </span>
                  <span>›</span>
                </button>
              ))}
            </section>
            <section className="card inboxMeter">
              <div className="cap">
                <h2>AI inbox</h2>
                <StatusIndicator
                  state={p.listening ? "Listening" : p.armed ? "Waiting" : "Paused"}
                  label={p.listening ? "Listening" : p.armed ? "Waiting" : "Off"}
                  pulse={!!p.listening}
                />
              </div>
              <div
                className="sdBars"
                aria-label="WhatsApp activity over seven days"
              >
                {p.week?.map((a) => {
                  const scale =
                    72 /
                    Math.max(
                      1,
                      ...p.week.flatMap((w) => [w.replies, w.received]),
                    );
                  const day = new Date(a.day).toLocaleDateString(undefined, {
                    weekday: "short",
                  });
                  return (
                    <button
                      key={a.day}
                      type="button"
                      title={
                        day +
                        " · " +
                        a.received +
                        " incoming, " +
                        a.replies +
                        " AI replies"
                      }
                      onClick={() => go(11)}
                    >
                      <svg width="100%" height="78" viewBox="0 0 26 78">
                        <rect
                          rx="3"
                          fill="#2563EB"
                          width="10"
                          y={76 - a.received * scale}
                          height={Math.max(2, a.received * scale)}
                        />
                        <rect
                          rx="3"
                          fill="#06B6D4"
                          x="13"
                          width="10"
                          y={76 - a.replies * scale}
                          height={Math.max(2, a.replies * scale)}
                        />
                      </svg>
                      {day}
                    </button>
                  );
                })}
              </div>
              <div className="sdKey">
                <span>Incoming</span>
                <span>AI replies</span>
              </div>
              <div className="pulse">
                <span>
                  <b>{p.received || 0}</b>Incoming today
                </span>
                <span>
                  <b>{p.replies || 0}</b>AI replies today
                </span>
              </div>
              <p>
                {p.listening
                  ? "Monitoring new direct messages."
                  : p.armed
                    ? "Check your WhatsApp connection."
                    : d.replySetup?.length
                      ? "Finish AI setup to answer new messages."
                      : "Enable the inbox to answer new messages."}
              </p>
              {can("outreach") && (
                <button onClick={() => go(2)}>Manage inbox</button>
              )}
            </section>
          </div>
          <Outcomes app={app} />
          <section className="card funnel">
            <div className="cap">
              <h2>Sales pipeline</h2>
              <button onClick={() => go(1)}>View leads</button>
            </div>
            <svg
              viewBox="0 0 1000 12"
              width="100%"
              height="12"
              preserveAspectRatio="none"
              role="img"
              aria-label="Current lead distribution"
            >
              <rect className="sd-funnel-track" width="1000" height="12" rx="6" />
              {groups.map((g, i) => (
                <rect
                  key={g.label}
                  x={
                    (1000 *
                      groups.slice(0, i).reduce((n, x) => n + x.count, 0)) /
                    (L.length || 1)
                  }
                  width={(1000 * g.count) / (L.length || 1)}
                  height="12"
                  className={"bar" + i}
                />
              ))}
            </svg>
            <div className="legend">
              {groups.map((g, i) => (
                <button key={g.label} onClick={() => go(g.review ? 2 : 1, g.stages.join("|"))}>
                  <span className={"bar" + i} />
                  {g.label} <b>{g.count}</b>
                </button>
              ))}
            </div>
            <small className="pipeline-note">
              Needs send review means WhatsApp did not confirm the exact outgoing bubble. Open the inbox and inspect those chats; Scoutdesk will not count an uncertain send as contacted.
            </small>
          </section>
        </>
      )}
      <div className="shortcuts">
        {can("training") && (
          <button onClick={() => go(7)}>
            <Glyph n={9} /> Train AI
          </button>
        )}
        {can("assistant") && (
          <button onClick={() => go(6)}>
            <Glyph n={7} /> Ask assistant
          </button>
        )}
      </div>
    </div>
  );
}
