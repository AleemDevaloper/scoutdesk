import { Glyph } from "./Home";
import { ask } from "./popup";
import React, { useEffect, useState } from "react";
import { api } from "./lib";
import { Button } from "./ui";

export function Trash({ app }) {
  const [items, setItems] = useState({ leads: [], conversations: [] }),
    [error, setError] = useState(""), [selected, setSelected] = useState([]), [busy, setBusy] = useState(false);
  const entries = [...items.leads.map(item=>({item,action:"leadPurge",key:"lead:"+item.id})), ...items.conversations.map(item=>({item,action:"chatPurge",key:"chat:"+item.id}))];
  const toggle = key => setSelected(old=>old.includes(key)?old.filter(k=>k!==key):[...old,key]);
  async function purge(all) {
    const targets=entries.filter(e=>all||selected.includes(e.key));
    if(!targets.length || !(await ask(`Permanently delete ${targets.length} trash items? This cannot be undone.`))) return;
    setBusy(true); const failures=[];
    try { for(const e of targets){try{await api(e.action,{id:e.item.id});setSelected(old=>old.filter(k=>k!==e.key));}catch(err){failures.push(e.key+": "+err.message);}} await load(); await app.refresh(); if(failures.length)setError(failures.join("; ")); } finally {setBusy(false);}
  }

  async function load() {
    const result = await api("trash", {});
    setItems(result);
    setError("");
  }

  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);

  async function change(action, item) {
    await api(action, { id: item.id });
    await load();
    await app.refresh();
  }

  return (
    <>
      <h1>Trash</h1>
      <p>
        Restore deleted leads and AI conversations, or permanently remove them.
        Activity and WhatsApp opt-out/suppression records are retained.
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="trashToolbar card pad"><label><input type="checkbox" disabled={busy||!entries.length} checked={entries.length>0&&entries.every(e=>selected.includes(e.key))} onChange={e=>setSelected(e.target.checked?entries.map(x=>x.key):[])}/> Select all</label><span>{entries.filter(e=>selected.includes(e.key)).length} selected</span><Button disabled={busy||!entries.some(e=>selected.includes(e.key))} action={()=>purge(false)}>Delete selected</Button><Button className="trashDanger" disabled={busy||!entries.length} action={()=>purge(true)}>Delete all</Button></div>
      <section className="card pad">
        <h2>Leads · {items.leads.length}</h2>
        {items.leads.map((lead) => (
          <div className="line" key={lead.id}>
            <div>
              <input aria-label={`Select ${lead.name}`} type="checkbox" disabled={busy} checked={selected.includes("lead:"+lead.id)} onChange={()=>toggle("lead:"+lead.id)}/> <b>{lead.name}</b>
              <br />
              <small>
                {[lead.city, lead.email, lead.phone]
                  .filter(Boolean)
                  .join(" · ")}
                {" · Deleted "}
                {new Date(lead.deletedAt).toLocaleString()}
              </small>
            </div>
            <Button disabled={busy} action={() => change("leadRestore", lead)}>Restore</Button>
            <Button
              disabled={busy}
              className="sdIcon"
              aria-label="Delete forever"
              title="Delete forever"
              action={async () => {
                if (!(await ask(`Permanently delete ${lead.name}?`))) return;
                await change("leadPurge", lead);
              }}
            >
              <Glyph n={12} />
              <span>Delete forever</span>
            </Button>
          </div>
        ))}
        {!items.leads.length && <p>No deleted leads.</p>}
      </section>
      <section className="card pad">
        <h2>AI conversations · {items.conversations.length}</h2>
        {items.conversations.map((conversation) => (
          <div className="line" key={conversation.id}>
            <div>
              <input aria-label={`Select ${conversation.title}`} type="checkbox" disabled={busy} checked={selected.includes("chat:"+conversation.id)} onChange={()=>toggle("chat:"+conversation.id)}/> <b>{conversation.title}</b>
              <br />
              <small>
                Deleted {new Date(conversation.deleted_at).toLocaleString()}
              </small>
            </div>
            <Button disabled={busy} action={() => change("chatRestore", conversation)}>
              Restore
            </Button>
            <Button
              disabled={busy}
              className="sdIcon"
              aria-label="Delete forever"
              title="Delete forever"
              action={async () => {
                if (
                  !(await ask(
                    `Permanently delete "${conversation.title}" and its messages?`,
                  ))
                )
                  return;
                await change("chatPurge", conversation);
              }}
            >
              <Glyph n={12} />
              <span>Delete forever</span>
            </Button>
          </div>
        ))}
        {!items.conversations.length && <p>No deleted AI conversations.</p>}
      </section>
    </>
  );
}
