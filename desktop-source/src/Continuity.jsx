import React, { useState, useEffect } from "react";
import { api } from "./lib";
import { Button } from "./ui";
import { Glyph } from "./Home";
import { ask } from "./popup";

export function Background({ app }) {
  const p = app.data.pulse || {},
    enabled = p.armed,
    missing = app.data.replySetup || [];
  return (
    <section className="card sdAlways">
      <div className="sdHead">
        <div className="sdBadge">
          <Glyph n={3} />
        </div>
        <div>
          <small>WHATSAPP WEB</small>
          <h2>Background AI inbox</h2>
        </div>
        <Button
          className="sdSwitch"
          role="switch"
          aria-checked={!!enabled}
          aria-label="Background AI inbox"
          disabled={!app.can("outreach") || (!enabled && !!missing.length)}
          action={async () => {
            if (
              !(await ask(
                enabled
                  ? "Disable independent replies and automatic reconnection? Any separately approved campaign keeps its own reply settings."
                  : "Enable automatic replies for verified direct messages on the linked business account? Customer messages and private notes go to your AI provider. Monitoring will resume when Scoutdesk restarts.",
              ))
            )
              return;
            await api("webBackground", { enabled: !enabled });
            await app.refresh();
          }}
        >
          <span />
          {enabled ? "Enabled" : "Disabled"}
        </Button>
      </div>
      <p>
        Keep answering customers when the dashboard is closed. Leave Scoutdesk
        running and your business account linked. No campaign is needed.
      </p>
      <div className="sdHealth">
        <div>
          <small>Inbox</small>
          <b className={p.listening ? "sdGreen" : ""}>
            {p.listening ? "Listening" : enabled ? "Connecting" : "Off"}
          </b>
        </div>
        <div>
          <small>Last check</small>
          <b>
            {p.lastCheck ? new Date(p.lastCheck).toLocaleTimeString() : "—"}
          </b>
        </div>
        <div>
          <small>Replies today</small>
          <b>{p.replies || 0}</b>
        </div>
      </div>
      {!app.can("outreach") ? (
        <p>Requires outreach access.</p>
      ) : (
        <div className="sdFoot">
          <small>
            {p.warning ||
              (!enabled && missing.length
                ? "Set up " + missing.join(", ")
                : "The worker retries a disconnected browser. QR login may be required.")}
          </small>
          <button onClick={() => app.go(2)}>Open WhatsApp</button>
        </div>
      )}
      {app.data.me.owner && app.data.windows && (
        <div className="sdFoot">
          <small>
            Launch Scoutdesk minimized at Windows sign-in for this user. Keep
            this installation folder in place.
          </small>
          <Button
            aria-pressed={app.data.autostart}
            action={async () => {
              if (
                await ask(
                  app.data.autostart
                    ? "Remove the Scoutdesk sign-in shortcut?"
                    : "Create a Startup shortcut for the current Windows user? This launches the local server at sign-in.",
                )
              ) {
                await api("startup", { enabled: !app.data.autostart });
                await app.refresh();
              }
            }}
          >
            {app.data.autostart ? "Remove auto-start" : "Start with Windows"}
          </Button>
        </div>
      )}
    </section>
  );
}
export function Checkpoint({ state, again, command }) {
  const [selected, select] = useState(0);
  const runs = state.stoppedRuns || [],
    r = runs.find((q) => q.id === selected) || runs[0];
  return (
    <div className="sdCheckpoint">
      <div className="sdHead">
        <div className="sdBadge">
          <Glyph n={5} />
        </div>
        <div>
          <small>CAMPAIGN PROGRESS</small>
          <h3>
            {r
              ? "Campaign #" + r.id + " · " + r.left + " remaining"
              : state.campaign
                ? "Campaign in progress"
                : "No paused campaign"}
          </h3>
        </div>
        {runs.length > 1 && (
          <select
            aria-label="Paused campaign"
            value={r.id}
            onChange={(e) => select(+e.target.value)}
          >
            {runs.map((q) => (
              <option key={q.id} value={q.id}>
                #{q.id} · {q.left} left · {new Date(q.at).toLocaleDateString()}
              </option>
            ))}
          </select>
        )}
        <div className="sdControls">
          {state.canPause && (
            <Button
              disabled={state.pausing}
              action={() => command("webCampaignPause")}
            >
              {state.pausing ? "Pausing…" : "Pause campaign"}
            </Button>
          )}
          <Button
            className="dark"
            disabled={!r || state.campaign || state.pausing}
            action={() => again(r.id)}
          >
            <Glyph n={8} /> Run again
          </Button>
        </div>
      </div>
      {r ? (
        <>
          <progress
            aria-label="Campaign progress"
            max={r.total}
            value={r.total - r.left}
          />
          <div className="sdFoot">
            <span>
              Next · {r.name} · position {r.next} of {r.total}
            </span>
            <small>Saved {new Date(r.at).toLocaleString()}</small>
          </div>
        </>
      ) : (
        <small>
          {state.canPause
            ? "Pause after the current contact. The independent inbox stays on."
            : "Run again becomes available when a stopped campaign has unattempted contacts."}
        </small>
      )}
    </div>
  );
}
export function Memory({ lead, app }) {
  const [items, set] = useState([]),
    [error, E] = useState("");
  useEffect(() => {
    let active = true;
    api("webMemory", { id: lead.id })
      .then((x) => {
        if (active) set(x);
      })
      .catch((e) => E(e.message));
    return () => {
      active = false;
    };
  }, [lead.id]);
  return (
    <div className="sdMemory">
      <h3>Customer memory</h3>
      <p>
        Private to this phone number. Newer preferences replace older ones.
        Removing a note keeps the original transcript.
      </p>
      {error && <p role="alert">{error}</p>}
      {!items.length && <small>No saved preferences yet.</small>}
      {items.map((m) => (
        <div key={m.kind} className="sdFoot">
          <div>
            <strong>{m.kind}</strong>
            <p>{m.quote}</p>
          </div>
          <Button
            title="Forget note"
            aria-label={"Forget " + m.kind}
            action={async () =>
              set(await api("webForget", { id: lead.id, kind: m.kind }))
            }
          >
            <Glyph n={12} />
          </Button>
        </div>
      ))}
      {app.can("training") && (
        <details>
          <summary>Teach AI from this conversation</summary>
          <Lesson app={app} />
        </details>
      )}
    </div>
  );
}
function Lesson({ app }) {
  const [text, T] = useState("");
  return (
    <>
      <p>
        Write a verified, reusable business fact. Exclude customer details and
        private offers.
      </p>
      <textarea
        value={text}
        maxLength={600}
        placeholder="Approved business fact"
        onChange={(e) => T(e.target.value)}
      />
      <Button
        disabled={!text.trim()}
        action={async () => {
          const { current } = await api("training", {});
          if (!(await ask("Publish this fact for all customers? " + text)))
            return;
          await api("approve", {
            text: current + "\n" + text.trim(),
            original: current,
          });
          await app.finish("Training published");
        }}
      >
        Approve for all customers
      </Button>
    </>
  );
}
