import { perform } from "./live-actions";
import {
  ActivityTimeline,
  StatusIndicator,
  deriveAgentState,
} from "./components/DesignSystem";
import React, { useEffect, useRef, useState } from "react";
import { api } from "./lib";
import { ask } from "./popup";
import { Glyph } from "./Home";
function AgentPanel({ agent, shot, aiState }) {
  const [view, V] = useState(""),
    [frame, F] = useState("");
  const working = !!agent?.working,
    events = agent?.events || [];
  useEffect(() => {
    if (view !== "screen") return;
    let alive = true,
      t;
    async function poll() {
      try {
        const r = await api("webFrame", {});
        if (alive) F(r.image || "");
      } catch {
        if (alive) F("");
      } finally {
        if (alive) t = setTimeout(poll, 1500);
      }
    }
    poll();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [view]);
  return (
    <section
      className={"agent62" + (working ? " agent62-working" : "")}
      aria-label="AI live activity"
    >
      <div className="agent62-head">
        <StatusIndicator
          state={aiState || (working ? "Thinking" : "Idle")}
          pulse={working || aiState === "Listening"}
        />
        <small>
          {agent?.shotsTaken
            ? agent.shotsTaken +
              " shot" +
              (agent.shotsTaken === 1 ? "" : "s")
            : "No shots"}
        </small>
        <button
          type="button"
          aria-pressed={view === "screen"}
          onClick={() => V(view === "screen" ? "" : "screen")}
        >
          Screen
        </button>
        <button
          type="button"
          aria-pressed={view === "steps"}
          onClick={() => V(view === "steps" ? "" : "steps")}
        >
          Steps
        </button>
      </div>
      <p className="agent62-step" title={agent?.step || ""}>
        {agent?.step || "Waiting for activity"}
      </p>
      {agent?.cursor && (
        <small className="agent62-cursor">
          Cursor · {agent.cursor.label || "Inspecting"} · (
          {Math.round(agent.cursor.x)}, {Math.round(agent.cursor.y)})
        </small>
      )}
      {agent?.vision && (
        <small className="agent62-vision">Vision model active</small>
      )}
      {view === "screen" && (
        <div className="agent62-screen">
          {frame || shot ? (
            <img src={frame || shot} alt="AI view of the WhatsApp screen" />
          ) : (
            <p>Open a conversation to see the AI screen.</p>
          )}
        </div>
      )}
      {view === "steps" && (
        <div className="agent62-log">
          <ActivityTimeline
            items={events.slice(0, 12)}
            emptyText="No AI steps recorded yet."
          />
        </div>
      )}
    </section>
  );
}
export function SideChat({ app, state, show, agent, shot, aiState }) {
  const [draft, D] = useState(""),
    [msgs, M] = useState([]),
    [busy, B] = useState(false),
    [error, E] = useState("");
  const key = "scout-side-" + app.data.me.name;
  const id = useRef(localStorage.getItem(key)),
    feed = useRef(null);
  useEffect(() => {
    let live = true;
    if (id.current)
      api("chatHistory", { id: id.current })
        .then((r) => {
          if (live) M(r.messages);
        })
        .catch(() => {
          id.current = null;
        });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [msgs, busy, error]);
  async function send(message) {
    if (busy || !message.trim()) return;
    B(true);
    E("");
    try {
      if(app.can("sales")&&app.can("outreach")){
        const plan=await api("chatLivePlan",{message:message.trim()})
        if(plan.kind!=="chat"){
          M(old=>[...old,{role:"user",content:message.trim()}])
          D("")
          const content=await perform(plan,app,api,ask)
          M(old=>[...old,{role:"assistant",content}])
          return
        }
      }
      if (!id.current) {
        id.current = (await api("chatCreate", {})).id;
        localStorage.setItem(key, id.current);
      }
      const r = await api("chatSend", {
        id: id.current,
        message: message.trim(),
        attachments: [],
      });
      M((old) => [...old, r.user, r.assistant]);
      D("");
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  return (
    <section style={show ? {} : { display: "none" }} className="copilot62">
      <div className="cap62">
        <img src="/spark.svg" width="30" />
        <b>AI assistant</b>
        <button
          title="Full assistant"
          aria-label="Full assistant"
          onClick={() => app.go(6)}
        >
          ↗
        </button>
      </div>
      <AgentPanel agent={agent} shot={shot} aiState={aiState} />
      <div className="task62">
        <small>WHATSAPP ACTIVITY</small>
        <p>{state.warning || (state.ready && state.logs?.[0]==="Browser closed" ? "WhatsApp connected" : state.logs?.[0]) || "Waiting for activity"}</p>
        {state.lastSendIssue && <div role="status" style={{marginBottom:8,fontSize:13,overflowWrap:"anywhere"}}><b>Previous issue · {state.lastSendIssue.name}</b><div>{state.lastSendIssue.reason}</div></div>}
        <span>
          {state.queued || 0} pending · {state.replies || 0} replies this
          session
        </span>
      </div>
      <div ref={feed} className="feed62" aria-live="polite">
        {!msgs.length && (
          <>
            <h3>How can I help?</h3>
            <p>
              Give one WhatsApp instruction or ask about your leads. Type “commands” for examples.
            </p>
            {["Commands","Test typing","Reply to this chat","Status"].map(
              (q) => (
                <button key={q} disabled={busy} onClick={() => send(q)}>
                  {q}
                </button>
              ),
            )}
          </>
        )}
        {msgs.map((m, i) => (
          <div key={i} data-role={m.role}>
            {m.content}
          </div>
        ))}
        {busy && <p>Working…</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(draft);
        }}
      >
        <textarea
          rows="2"
          placeholder="Ask or give a WhatsApp command…"
          maxLength={8000}
          value={draft}
          onChange={(e) => D(e.target.value)}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              send(draft);
            }
          }}
        />
        <button
          className="dark"
          aria-label="Send to assistant"
          disabled={busy || !draft.trim()}
        >
          ↑
        </button>
      </form>
    </section>
  );
}
export function Workspace({ app, blocked }) {
  const [s, S] = useState({}),
    [error, E] = useState(""),
    [busy, B] = useState(false),
    [show, V] = useState(true),
    [agent, A] = useState(null),
    [shot, Shot] = useState("");
  const el = useRef(null),
    lastShot = useRef(0),
    ticket = app.data.dockTicket;
  const load = () => api("webStatus", {}).then(S);
  useEffect(() => {
    if (!app.can("outreach")) return;
    let alive = true,
      t;
    async function poll() {
      try {
        const r = await api("webAgentActivity", { shot: lastShot.current });
        if (!alive) return;
        A(r);
        if (r.shot?.image) {
          lastShot.current = r.shot.id;
          Shot(r.shot.image);
        }
      } catch {}
      finally {
        if (alive) t = setTimeout(poll, 1600);
      }
    }
    poll();
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, []);
  useEffect(() => {
    let timer,
      live = true;
    async function poll() {
      try {
        await load();
      } catch (e) {
        E(e.message);
      } finally {
        if (live) timer = setTimeout(poll, 2000);
      }
    }
    poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  useEffect(() => {
    const host = window.scoutDesktop;
    if (!host || !ticket || blocked) return;
    function place() {
      if (!el.current || document.querySelector("dialog[open],.scrim"))
        return host.bounds(null);
      const { x, y, width, height } = el.current.getBoundingClientRect();
      host.bounds({ x, y, width, height, ticket });
    }
    const resize = new ResizeObserver(place);
    resize.observe(el.current);
    const dialog = new MutationObserver(place);
    dialog.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    const t = setInterval(place, 4000);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    place();
    return () => {
      clearInterval(t);
      dialog.disconnect();
      resize.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      host.bounds(null);
    };
  }, [blocked, ticket]);
  async function run(a) {
    if (busy) return;
    if(a==="webTypingTest" && !(await ask("Type a test draft into this saved, opted-in chat? Nothing will be sent. Delete the draft afterwards.")))return;
    if (
      a === "webInbox" &&
      !(await ask(
        (s.armed || s.inbox)
          ? "Disable independent automatic replies? Campaign settings remain separate."
          : "Enable automatic replies to verified direct messages? Customer text goes to your configured provider.",
      ))
    )
      return;
    B(true);
    E("");
    try {
      await api(a, a === "webInbox" ? { enabled: !(s.armed || s.inbox) } : {});
      await load();
      await app.refresh();
    } catch (e) {
      E(e.message);
    } finally {
      B(false);
    }
  }
  const assistant = app.can("assistant");
  const heldCount =
    app.data?.leads?.filter((l) => l.signal?.held)?.length || 0;
  const aiState = deriveAgentState(s, agent, heldCount);
  const aiGlowActive = !!(s.listening || s.armed || agent?.working);
  return (
    <div className="workspace62">
      <div className="toolbar62">
        <strong>
          <Glyph n={3} /> WhatsApp Web
        </strong>
        <StatusIndicator
          state={aiState}
          label={
            s.listening
              ? s.campaign
                ? "Campaign · " + aiState
                : aiState
              : s.armed
                ? "Reconnecting"
                : s.ready
                  ? s.campaign
                    ? "Campaign active"
                    : "Connected · Paused"
                  : s.browserOpen
                    ? "Link account"
                    : "Offline"
          }
          pulse={aiGlowActive}
        />
        <span className="sd-toolbar-spacer" />
        <button onClick={() => app.go(2)}>Campaigns</button>
        {!s.ready && <button disabled={busy || s.running} onClick={() => run("webOpen")}>{busy ? "Connecting…" : "Reopen WhatsApp"}</button>}
        {!s.running&&s.ready&&app.can("sales")&&app.can("outreach")&&<button disabled={busy} onClick={()=>run("webTypingTest")}>Test typing</button>}
        <button
          disabled={busy || (!s.ready && !s.armed) || !!s.campaign}
          onClick={() => run("webInbox")}
        >
          {(s.armed || s.inbox) ? "Pause inbox" : "Enable AI inbox"}
        </button>
        {assistant && (
          <button aria-pressed={show} onClick={() => V(!show)}>
            {show ? "Hide AI" : "Show AI"}
          </button>
        )}
      </div>
      {(error || s.warning) && (
        <div role="alert" className="warn62">
          {error || s.warning}
        </div>
      )}
      <div className="split62">
        <div className={"slot62-frame" + (aiGlowActive ? " is-ai-live" : "")}>
          <div className="slot62" ref={el}>
            <div>
              <img src="/mark.svg" width="52" alt="" />
              <h2>Link WhatsApp Web</h2>
              <p>
                Open the QR code here and scan it from Linked devices on your
                phone.
              </p>
              <button
                className="dark"
                disabled={busy}
                onClick={() => run("webOpen")}
              >
                {busy ? "Connecting…" : "Connect here"}
              </button>
            </div>
          </div>
        </div>
        {assistant && (
          <SideChat
            show={show}
            app={app}
            state={s}
            agent={agent}
            shot={shot}
            aiState={aiState}
          />
        )}
      </div>
      <div className="foot62">
        {s.listening
          ? "Replies stay active when you leave this tab."
          : "Use the inbox controls to manage automatic replies."}{" "}
        ·{" "}
        {s.lastCheck
          ? "Last check " + new Date(s.lastCheck).toLocaleTimeString()
          : "No scan yet"}
      </div>
    </div>
  );
}
