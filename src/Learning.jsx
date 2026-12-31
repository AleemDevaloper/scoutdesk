import React, { useState, useEffect } from "react";
import { api } from "./lib";
import { ask } from "./popup";
import { Button, Modal } from "./ui";
const tabs = {
  review: "Mistakes to review",
  approved: "Approved lessons",
  notes: "Customer notes",
  messages: "Chat history",
  training: "Training",
  documents: "Documents",
};
const info = {
  review:
    "Potential corrections after an AI reply. These are language matches, not confirmed mistakes. Review the exchange before publishing a correction.",
  approved:
    "Approved guidance is stored on this computer. The next reply uses up to six relevant shared lessons and four private corrections. Delete outdated guidance to stop using it.",
  notes:
    "Short quotes about needs, timing, budget, preferences, business, concerns and corrections. Only the matching customer gets this context. Forgetting a note leaves the chat history intact.",
  messages:
    "Recorded customer messages, openings and AI replies. Choose any exchange to teach a correction. Search by text or international number.",
  training:
    "Your current business profile and training chat. Drafts are not live until published in Business training.",
  documents:
    "Previews of the first 1,000 extracted characters. Only approved documents are used in replies.",
};
export function Learning({ app }) {
  const [tab, T] = useState("review"),
    [q, Q] = useState(""),
    [offset, O] = useState(0),
    [d, D] = useState(null),
    [error, E] = useState(""),
    [tick, R] = useState(0),
    [editing, S] = useState(null),
    [text, B] = useState(""),
    [scope, P] = useState("private"),
    [notice, N] = useState("");
  const reload = () => R((i) => i + 1);
  function change(t) {
    T(t);
    Q("");
    O(0);
    D(null);
    N("");
  }
  useEffect(() => {
    let live = true,
      timer;
    async function load() {
      try {
        const data = await api("aiMemory", { op: "list", tab, q, offset });
        if (!live) return;
        E("");
        D(data);
        if (!data.rows.length && offset) {
          O(Math.max(0, offset - 30));
          return;
        }
        timer = setTimeout(load, data.more ? 400 : 15000);
      } catch (e) {
        if (live) E(e.message);
      }
    }
    timer = setTimeout(load, 200);
    return () => {
      clearTimeout(timer);
      live = false;
    };
  }, [tab, q, offset, tick]);
  function edit(r) {
    S(r);
    B("");
    P(r.source ? "private" : "shared");
  }
  async function remove(x) {
    if (
      await ask(
        "Remove this item from active memory? Saved conversations will remain.",
      )
    ) {
      await api("aiMemory", x);
      reload();
    }
  }
  return (
    <div className="learn64">
      <header>
        <div>
          <small>LOCAL WORKSPACE · SUPER ADMIN</small>
          <h1>AI memory</h1>
          <p>Switch AI providers without losing saved business knowledge.</p>
        </div>
        <div className="flex">
          <button onClick={reload} title="Refresh" aria-label="Refresh memory">
            ↻
          </button>
          <button className="dark" onClick={() => edit({})}>
            + New lesson
          </button>
        </div>
      </header>
      <div className="memtabs">
        {Object.entries(tabs).map(([k, v]) => (
          <button key={k} aria-pressed={tab === k} onClick={() => change(k)}>
            {v} <b>{d?.stats[k] ?? "–"}</b>
          </button>
        ))}
      </div>
      <section className="card pad">
        <div className="flex">
          <h2>{tabs[tab]}</h2>
          <input
            type="search"
            aria-label="Search memory"
            value={q}
            placeholder="Search text or phone"
            onChange={(e) => {
              Q(e.target.value);
              O(0);
            }}
          />
          {["training", "documents"].includes(tab) && (
            <button onClick={() => app.go(7)}>Business training ↗</button>
          )}
        </div>
        <p>{info[tab]}</p>
        {notice && <strong role="status">{notice}</strong>}
        {error && <p role="alert">{error}</p>}
        {d?.more && <p>Reviewing older chat history…</p>}
        {d?.profile && (
          <div className="fact64">
            <b>Published business facts</b>
            <p>{d.profile}</p>
          </div>
        )}
        {!d && !error && <p>Loading local records…</p>}
        {d && !d.rows.length && (
          <div className="empty64">
            <h3>
              {q
                ? "No matches"
                : tab === "review"
                  ? "No pending corrections"
                  : "No saved records yet"}
            </h3>
            {tab === "review" && (
              <button onClick={() => change("messages")}>
                Review chat history
              </button>
            )}
          </div>
        )}
        {d?.rows.map((r) => (
          <div className="entry64" key={r.n}>
            <div className="line64">
              <b>{r.label}</b>
              {r.phone && <span>+{r.phone}</span>}
              {r.author && <span>{r.author}</span>}
              {r.at > 0 && <time>{new Date(r.at).toLocaleString()}</time>}
              {tab === "documents" && (
                <span>{r.approved ? "Approved" : "Draft"}</span>
              )}
            </div>
            {r.previous && <blockquote>AI · {r.previous}</blockquote>}
            <p>{r.body}</p>
            <div className="flex">
              {r.source && (
                <button onClick={() => edit(r)}>Teach correction</button>
              )}
              {tab === "review" && (
                <Button
                  action={async () => {
                    await api("aiMemory", { op: "dismiss", source: r.source });
                    reload();
                  }}
                >
                  Dismiss
                </Button>
              )}
              {tab === "approved" && (
                <Button action={() => remove({ op: "delete", id: r.n })}>
                  Remove lesson
                </Button>
              )}
              {tab === "notes" && (
                <Button
                  action={() =>
                    remove({ op: "forget", phone: r.phone, kind: r.label })
                  }
                >
                  Forget note
                </Button>
              )}
            </div>
          </div>
        ))}
        <div className="flex">
          <button disabled={!offset} onClick={() => O(offset - 30)}>
            Previous
          </button>
          <span>Page {1 + offset / 30}</span>
          <button disabled={!d?.next} onClick={() => O(offset + 30)}>
            Next
          </button>
        </div>
      </section>
      {editing && (
        <Modal title="Teach a lesson" close={() => S(null)}>
          {editing.body && <blockquote>{editing.body}</blockquote>}
          <label>
            Apply to
            <select value={scope} onChange={(e) => P(e.target.value)}>
              {editing.source && (
                <option value="private">Only +{editing.phone}</option>
              )}
              <option value="shared">All customers</option>
            </select>
          </label>
          <label>
            What should the AI do next time?
            <textarea
              rows="5"
              maxLength="500"
              value={text}
              onChange={(e) => B(e.target.value)}
              placeholder="For pricing questions, ask how many users need access before offering a quote."
            />
          </label>
          <p>
            {scope === "shared"
              ? "Use a general rule without personal details. Shared guidance may be sent to your AI provider."
              : "Only this customer’s reply prompts will include this correction."}
          </p>
          <Button
            className="dark"
            disabled={text.trim().length < 5}
            action={async () => {
              if (
                scope === "shared" &&
                !(await ask(
                  "Publish this lesson for every customer? Confirm that it is accurate and contains no personal information.",
                ))
              )
                return;
              await api("aiMemory", {
                op: "publish",
                body: text,
                scope,
                source: editing.source,
                confirmShared: scope === "shared",
              });
              S(null);
              change("approved");
              N("Lesson saved locally. Future replies can use it.");
              reload();
            }}
          >
            Approve lesson
          </Button>
        </Modal>
      )}
    </div>
  );
}
