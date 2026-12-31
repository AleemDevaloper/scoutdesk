import React, { useState, useEffect } from "react";
import { api } from "./lib";
const time = (t) => new Date(t).toLocaleString();
export function Growth({ app }) {
  const [r, R] = useState(null),
    [msg, M] = useState(""),
    [id, I] = useState(""),
    [busy, B] = useState(false);
  const leads = app.data.leads.filter((l) => !l.sample),
    d = r?.deals.find((l) => l.id === +id);
  async function call(op, x = {}) {
    B(true);
    M("");
    try {
      R(await api("growth", { op, id: +id, ...x }));
      if (op !== "read") {
        M("Saved");
        await app.refresh();
      }
    } catch (e) {
      M(e.message);
    } finally {
      B(false);
    }
  }
  useEffect(() => {
    call("read");
  }, []);
  function form(op) {
    return (e) => {
      e.preventDefault();
      const x = Object.fromEntries(new FormData(e.currentTarget));
      if (x.at) x.at = Date.parse(x.at);
      call(op, x);
    };
  }
  return (
    <div className="growth">
      <div className="flex">
        <h1>Sales desk</h1>
        <button disabled={busy} onClick={() => call("read")}>
          Refresh
        </button>
      </div>
      {msg && <p role="status">{msg}</p>}
      {r && (
        <fieldset disabled={busy}>
          <section className="pad card">
            <h2>Campaign performance</h2>
            <p>
              Real leads grouped by campaign or source. Revenue counts converted
              deals only. Use one currency throughout.
            </p>
            <div className="gtable">
              <table>
                <thead>
                  <tr>
                    {[
                      "Campaign",
                      "Leads",
                      "Qualified",
                      "Booked now",
                      "Won",
                      "Conversion",
                      "Revenue",
                    ].map((a) => (
                      <th key={a}>{a}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.groups.map((g) => (
                    <tr key={g.name}>
                      <td data-label="Campaign">{g.name}</td>
                      <td data-label="Leads">{g.total}</td>
                      <td data-label="Qualified">{g.qualified}</td>
                      <td data-label="Booked now">{g.booked}</td>
                      <td data-label="Won">{g.won}</td>
                      <td data-label="Conversion">
                        {((100 * g.won) / g.total).toFixed(1)}%
                      </td>
                      <td data-label="Revenue">
                        {(g.revenue / 100).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!r.groups.length && (
              <p>Add your first real lead to start tracking sales.</p>
            )}
          </section>
          <div className="gcols">
            <section className="card pad">
              <h2>Deal & follow-up</h2>
              <select
                aria-label="Customer"
                value={id}
                onChange={(e) => I(e.target.value)}
              >
                <option value="">Choose a customer</option>
                {leads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name} · {l.phone || l.email}
                  </option>
                ))}
              </select>
              {id && (
                <div key={id}>
                  <form onSubmit={form("deal")}>
                    <label>
                      Campaign
                      <input
                        name="campaign"
                        defaultValue={d?.campaign}
                        maxLength={100}
                      />
                    </label>
                    <label>
                      Deal value
                      <input
                        name="value"
                        type="number"
                        step=".01"
                        min="0"
                        defaultValue={(d?.cents || 0) / 100}
                      />
                    </label>
                    <button>Save deal</button>
                  </form>
                  <form onSubmit={form("remind")}>
                    <label>
                      Remind me at
                      <input name="at" type="datetime-local" required />
                    </label>
                    <input name="note" placeholder="Next action" required />
                    <button>Set reminder</button>
                  </form>
                </div>
              )}
              {!r.tasks.length && (
                <p>
                  No pending reminders. Replies, handovers and closed deals
                  cancel reminders automatically.
                </p>
              )}
              {r.tasks.map((t) => (
                <div className="gitem" key={t.id}>
                  <strong>
                    {t.due <= Date.now() ? "Due · " : ""}
                    {t.name}
                  </strong>
                  <p>
                    {time(t.due)} · {t.owner} · {t.note}
                  </p>
                  <button onClick={() => call("done", { id: t.id })}>
                    Complete
                  </button>
                </div>
              ))}
            </section>
            <section className="card pad">
              <h2>Demo calendar</h2>
              <p>
                Publish 30-minute slots in your local time. Customers can send
                SLOTS and reply BOOK plus a number. WhatsApp shows UTC.
              </p>
              <form onSubmit={form("slot")}>
                <input
                  aria-label="Appointment time"
                  type="datetime-local"
                  name="at"
                  required
                />
                <button>Add availability</button>
              </form>
              {r.slots.map((s) => (
                <div className="gitem" key={s.id}>
                  <b>
                    #{s.id} · {time(s.at)}
                  </b>
                  <p>
                    {s.lead
                      ? "Booked · " +
                        (leads.find((l) => l.id === s.lead)?.name || "Customer")
                      : "Available"}
                  </p>
                  {!s.lead && (
                    <button onClick={() => call("remove", { id: s.id })}>
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </section>
            <section className="card pad">
              <h2>Handover briefs</h2>
              {!r.holds.length && <p>No open handovers.</p>}
              {r.holds.map((h) => (
                <div className="gitem" key={h.id}>
                  <strong>
                    {h.name} · {h.reason}
                  </strong>
                  <p>{h.text}</p>
                  <button onClick={() => call("brief", { id: h.id })}>
                    Generate summary
                  </button>{" "}
                  <button onClick={() => app.go(8, h.id)}>Review</button>
                </div>
              ))}
            </section>
            <section className="card pad">
              <h2>Training review</h2>
              <p>
                Review unanswered questions. Only approved business facts are
                added to training.
              </p>
              {r.gaps.map((g) => (
                <div key={g.id} className="gitem">
                  <b>{g.question}</b>
                  {app.can("training") && (
                    <form onSubmit={form("answer")}>
                      <input type="hidden" name="id" value={g.id} />
                      <textarea
                        required
                        name="answer"
                        placeholder="Write a standalone fact including the topic"
                      />
                      <button>Approve & publish</button>
                    </form>
                  )}
                </div>
              ))}
            </section>
          </div>
          <section className="card pad">
            <h2>Inbox recovery</h2>
            <p>
              Check the original conversation before replying manually.
              Unconfirmed sends are never automatically resent.
            </p>
            {!r.issues.length && <p>No outstanding warnings.</p>}
            {r.issues.map((i) => (
              <div key={i.id} className="gitem">
                {time(i.at)} · {i.reason}{" "}
                <button onClick={() => call("dismiss", { id: i.id })}>
                  Mark reviewed
                </button>
              </div>
            ))}
          </section>
        </fieldset>
      )}
    </div>
  );
}
