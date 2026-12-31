import {Operator} from "./Control"
import React, { useState, useEffect, useRef } from "react";
import { api } from "./lib";
import { Memory } from "./Continuity";
import { Button } from "./ui";
import { ask } from "./popup";
export function Journal({ app }) {
  const [rows, R] = useState([]),
    [id, I] = useState(Number(app.focus)||undefined),
    [q, Q] = useState(""),
    [only, O] = useState(false),
    [err, E] = useState("");
  useEffect(() => {
    let live = true,
      t;
    async function load() {
      try {
        let r = await api("webJournal", {});
        if (live) {
          R(r);
          E("");
        }
      } catch (e) {
        if (live) E(e.message);
      } finally {
        if (live) t = setTimeout(load, 6000);
      }
    }
    load();
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, []);
  const list = rows.filter(
      (r) =>
        (!only || r.ai) &&
        (r.name + " " + r.phone).toLowerCase().includes(q.toLowerCase()),
    ),
    lead = list.find((r) => r.id === id) || list[0];
  return (
    <>
      <h1>Conversations</h1>
      <p>
        WhatsApp messages recorded by Scoutdesk · {rows.length} contacts ·{" "}
        {rows.reduce((a, b) => a + b.ai, 0)} AI replies
      </p>
      {err}
      <div className="jr card">
        <div className="jrSide">
          <input
            placeholder="Search name or number"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          <label>
            <input
              type="checkbox"
              checked={only}
              onChange={(e) => O(e.target.checked)}
            />{" "}
            AI replied
          </label>
          {list.map((r) => (
            <button
              key={r.id}
              aria-pressed={r === lead}
              onClick={() => I(r.id)}
            >
              <strong>{r.name}</strong>
              <small>
                {r.role} · {r.body}
              </small>
              <small>
                {r.n} messages · {r.ai} AI
              </small>
            </button>
          ))}
        </div>
        {lead ? (
          <Thread key={lead.id} lead={lead} app={app} />
        ) : (
          <p>No matching recorded conversations.</p>
        )}
      </div>
    </>
  );
}
function Thread({ lead, app }) {
  const [log, L] = useState([]),
    [older, B] = useState(false),
    [docs, D] = useState([]),
    [file, F] = useState(""),
    [error, E] = useState(""),
    box = useRef();
  useEffect(() => {
    let live = true;
    api("webJournal", { id: lead.id })
      .then((r) => {
        if (!live) return;
        const el = box.current,
          down =
            !el.children.length ||
            el.scrollHeight - el.scrollTop - el.clientHeight < 90;
        L(old=>{
          const anchor=old.findIndex(m=>m.seq===r.items[0]?.seq)
          return anchor>0?[...old.slice(0,anchor),...r.items]:r.items
        });
        if (!log.length) B(r.older);
        if (down) requestAnimationFrame(() => (el.scrollTop = el.scrollHeight));
      })
      .catch((e) => E(e.message));
    return () => {
      live = false;
    };
  }, [lead.at, lead.role, lead.n, lead.body]);
  useEffect(() => {
    if (app.can("training") && app.can("outreach"))
      api("trainingDocuments", {})
        .then((r) =>
          D(
            r.documents.filter(
              (d) => d.approved && /\.(pdf|docx)$/i.test(d.name),
            ),
          ),
        )
        .catch((e) => E(e.message));
  }, []);
  return (
    <section>
      <h2>
        {lead.name} · +{lead.phone}
      </h2>
      <Operator app={app} id={lead.id}/>
      <small>
        Recorded locally · {lead.role==="Customer"?"Customer wrote last":"Latest activity from your side"} · Delivery unconfirmed
      </small>
      {error}
      {older && (
        <Button
          action={async () => {
            let r = await api("webJournal", {
              id: lead.id,
              before: log[0].seq,
            });
            L((old) => [...r.items, ...old]);
            B(r.older);
          }}
        >
          Earlier messages
        </Button>
      )}
      <div className="jrLog" ref={box}>
        {log.map((m) => (
          <article key={m.seq} data-role={m.role}>
            <small>
              {m.role} · {m.copied?"Copied ":""}{new Date(m.at).toLocaleString()}
            </small>
            {m.body}
          </article>
        ))}
      </div>
      {docs.length > 0 && (
        <div className="jrFile">
          <select
            aria-label="Approved file"
            value={file}
            onChange={(e) => F(e.target.value)}
          >
            <option value="">Choose an approved brochure</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <Button
            disabled={!file}
            action={async () => {
              if (
                await ask(
                  "Send " +
                    docs.find((d) => d.id === +file).name +
                    " to " +
                    lead.name +
                    " +" +
                    lead.phone +
                    " on WhatsApp?",
                )
              ) {
                await api("webSendDocument", {
                  id: lead.id,
                  documentId: +file,
                });
                F("");
                await app.finish("Document visible in chat");
              }
            }}
          >
            Send file
          </Button>
        </div>
      )}
      <details>
        <summary>Customer memory & training</summary>
        <Memory app={app} lead={lead} />
      </details>
    </section>
  );
}
