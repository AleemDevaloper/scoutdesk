import React, { useState, useEffect } from "react";
import { api } from "./lib";
import { Button } from "./ui";
import { ask } from "./popup";
export const filters = {
  noPhone: "Missing phone",
  unavailable: "Not on WhatsApp",
  openingVisible: "Openings visible",
  responded: "Responded",
  interested: "Interested",
  webAttempted: "Opening attempts",
  uncertainOpening: "Unconfirmed",
};
export function Outcomes({ app }) {
  const rows = app.data.leads.filter((l) => !l.sample);
  return (
    <section className="card pad sdOut">
      <div className="flex">
        <h2>WhatsApp results</h2>
        <small>{rows.length} real leads · all time</small>
      </div>
      {app.data.pulse?.uncertain > 0 && (
        <div className="review61">
          <b>{app.data.pulse.uncertain} openings unconfirmed</b>
          <span>
            Repeat openings are blocked. Review the chats before following up.
          </span>
          <button onClick={() => app.go(1, "wa:uncertainOpening")}>
            See leads →
          </button>
        </div>
      )}
      <div className="sdCounts">
        {Object.entries(filters).map(([key, label]) => (
          <button key={key} onClick={() => app.go(1, "wa:" + key)}>
            <span>{label}</span>
            <b>{rows.filter((l) => l[key]).length}</b>
          </button>
        ))}
      </div>
      <small>
        Select a count to see names and export. Interested leads are a subset of
        recorded replies. Unchecked numbers are excluded from unavailable
        accounts.
      </small>
    </section>
  );
}
export function LiveWhatsApp({ app }) {
  const [open, O] = useState(false),
    [frame, F] = useState(""),
    [status, T] = useState(null),
    [error, E] = useState("");
  useEffect(() => {
    if (!open) return;
    let alive = true,
      t;
    async function poll() {
      try {
        const s = await api("webStatus", {});
        if (!alive) return;
        T(s);
        const r = await api("webFrame", {});
        if (alive) {
          F(r.image);
          E("");
        }
      } catch (e) {
        if (alive) {
          E(e.message);
          F("");
        }
      } finally {
        if (alive) t = setTimeout(poll, 2000);
      }
    }
    poll();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open]);
  if (!app.can("outreach")) return null;
  return (
    <section className="card pad sdLive">
      <div className="flex">
        <h2>WhatsApp Web</h2>
        <button
          aria-expanded={open}
          onClick={() => {
            F("");
            E("");
            O(!open);
          }}
        >
          {open ? "Hide live view" : "Show live view"}
        </button>
      </div>
      {open && (
        <>
          <p>
            {status?.listening
              ? "Listening for customers"
              : status?.warning || "Inbox inactive"}{" "}
            · View only · refreshes every two seconds
          </p>
          {frame ? (
            <img src={frame} alt="Linked WhatsApp conversation" />
          ) : (
            <p>{error || "Loading conversation…"}</p>
          )}
          {status?.logs?.slice(0, 4).map((s, i) => (
            <p key={i}>{s}</p>
          ))}
          <button onClick={() => app.go(2)}>Manage inbox</button>
        </>
      )}
    </section>
  );
}
export function Diagnostics({ app, state }) {
  const [message, M] = useState(""),
    [question, Q] = useState("");
  const checkable = app.data.leads
    .filter(
      (l) =>
        l.recentOutbound &&
        !l.sample &&
        !l.signal?.held &&
        !state.watching?.includes(l.id) &&
        !["Lost", "Blocked"].includes(l.stage),
    )
    .slice(0, 30);
  return (
    <>
      {state.modelHealth && (
        <div className="health61" data-ok={state.modelHealth.ok} role="status">
          <b>
            {state.modelHealth.probe ? "Draft test" : "Customer reply model"} ·{" "}
            {state.modelHealth.ok ? "Valid response" : "Failed"}
          </b>
          <span>
            {new Date(state.modelHealth.at).toLocaleTimeString()} ·{" "}
            {(state.modelHealth.ms / 1000).toFixed(1)}s
          </span>
          {state.modelHealth.detail && <span>{state.modelHealth.detail}</span>}
        </div>
      )}
      <details className="sdDiag">
        <summary>Reply diagnostics & missed messages</summary>
        <p>
          Test the WhatsApp reply model with your approved business facts. No
          message will be sent.
        </p>
        <input
          aria-label="Test customer question"
          placeholder="What services do you offer?"
          value={question}
          maxLength={500}
          onChange={(e) => Q(e.target.value)}
        />
        <Button
          action={async () => {
            M("Checking reply model…");
            try {
              const r = await api("webProbe", { question });
              M("Model result · " + r.answer);
            } catch (e) {
              M(e.message);
            }
          }}
        >
          Test AI reply
        </Button>
        <Button
          disabled={!state.listening || !checkable.length}
          action={async () => {
            if (
              !(await ask(
                "Open up to 30 recent conversations and automatically reply to verified unanswered messages? Chats may be marked read.",
              ))
            )
              return;
            const r = await api("webCatchUp", {
              ids: checkable.map((l) => l.id),
            });
            M(
              "Queued " +
                r.queued +
                " chat checks. Follow progress in Activity or WhatsApp live.",
            );
          }}
        >
          Check recent chats ({checkable.length})
        </Button>
        <p>
          Checks the latest 24 hours of logged outgoing conversations outside
          active monitoring. Only replies after a matching outgoing message
          qualify.
        </p>
        {message && <p role="status">{message}</p>}
        {state.contacts
          ?.filter((c) => c.reason && /Paused|review|retry/i.test(c.status))
          .slice(0, 8)
          .map((c) => (
            <p key={c.id}>
              {c.name} · {c.status} · {c.reason}
            </p>
          ))}
      </details>
    </>
  );
}
