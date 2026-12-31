import React, { useEffect, useState, useRef } from "react";
import { ask } from "./popup";
import { api } from "./lib";
import { duplicates } from "../prospect";
import { Button } from "./ui";
export function Quality({ app, rows }) {
  const [manualSource, setManualSource] = useState(""),
    [manualAttested, setManualAttested] = useState(false),
    [manualError, setManualError] = useState("");
  const d = duplicates(app.data.leads),
    safe = d.filter((x) => x.safe);
  const manualList = rows.filter(
    (l) =>
      l.phone &&
      !l.waOK &&
      !l.sample &&
      l.stage !== "Blocked" &&
      /^[1-9]\d{6,14}$/.test(l.phone),
  );
  const selectionKey=manualList.map(l=>l.id+"-"+l.phone).join(",");
  useEffect(()=>setManualAttested(false),[selectionKey]);
  const manuallyConfirmedCount = rows.filter(
    (l) =>
      l.phone &&
      l.waOK &&
      !l.sample &&
      l.stage !== "Blocked" &&
      /^[1-9]\d{6,14}$/.test(l.phone),
  ).length;
  return (
    <>
      <section className="card pad upgrade quality-manual">
        <h2>Confirm WhatsApp opt-in manually</h2>
        <p>
          Confirm consent from your own verified source. This option does not
          establish registration. Recipient verification still occurs before sending.
        </p>
        <small>
          {manualList.length
            ? `${manualList.length} eligible lead(s) need manual confirmation`
            : manuallyConfirmedCount
              ? `${manuallyConfirmedCount} eligible lead(s) are already confirmed`
              : "No eligible leads in the current filter"}
        </small>
        <label>
          Manual confirmation evidence
          <input
            aria-label="Manual confirmation evidence"
            value={manualSource}
            maxLength={300}
            placeholder="Private consent form, CRM record or message reference"
            onChange={(event) => setManualSource(event.target.value)}
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={manualAttested}
            onChange={(event) => setManualAttested(event.target.checked)}
          />
          I verified that every eligible lead in this filter explicitly opted in.
        </label>
        {manuallyConfirmedCount > 0 && (
          <button
            type="button"
            onClick={async () => {
              if (!(await ask(
                `Reset WhatsApp opt-in confirmation for ${manuallyConfirmedCount} lead(s) in this filter? This does not delete lead history.`,
              ))) return;
              try {
                const r = await api("leadOptInReset", {
                  ids: rows
                    .filter((lead) => lead.waOK)
                    .map((lead) => lead.id),
                });
                await app.finish(
                  `Reset WhatsApp opt-in confirmation for ${r.reset} lead(s).`,
                );
              } catch (error) {
                setManualError(error.message);
              }
            }}
          >
            Reset confirmed opt-ins ({manuallyConfirmedCount})
          </button>
        )}
        <p role="status">{!manualList.length?(manuallyConfirmedCount?"Consent already saved.":"No unconfirmed contacts with a valid international number. Check filters, country codes, sample and blocked leads."):!manualSource.trim()?"Enter your evidence reference.":!manualAttested?"Tick the confirmation box to continue.":manualList.length+" ready to confirm"}</p>
        {manualList.length>500&&<p role="alert">Narrow the filter to 500 contacts or fewer before confirming.</p>}
        {manualError && <p className="error" role="alert">{manualError}</p>}
        <button
          type="button"
          className="dark"
          disabled={
            manualList.length>500 || !manualList.length ||
            !manualSource.trim() ||
            !manualAttested
          }
          onClick={async () => {
            setManualError("");
            if (!(await ask(
              `Confirm WhatsApp opt-in manually for ${manualList.length} eligible lead(s)?`,
            ))) return;
            try {
              const r = await api("leadOptInConfirm", {
                ids: manualList.map((lead) => lead.id),
                evidenceSource: manualSource,
                confirm: true,
              });
              if (!r.confirmed) {
                setManualError(
                  "These leads are already confirmed. No opt-in changes were made.",
                );
                return;
              }
              setManualSource("");
              setManualAttested(false);
              await app.finish(
                `Manual WhatsApp opt-in confirmed for ${r.confirmed} lead(s).`,
              );
            } catch (error) {
              setManualError(error.message);
            }
          }}
        >
          Confirm all manually verified opt-ins
        </button>
      </section>
      <section className="card pad upgrade quality-duplicates">
        <h2>Duplicate lead review</h2>
        <p>{d.length} possible duplicates across all leads.</p>
        <Button
          disabled={!safe.length}
          action={async () => {
            if (await ask(
              `Move ${safe.length} duplicate leads across all pages to Trash? Review the list before confirming.`,
            )) {
              const r = await api("leadTrashBulk", {
                ids: safe.map((x) => x.id),
                duplicatesOnly: true,
              });
              await app.finish(r.deleted + " duplicates moved to Trash");
            }
          }}
        >
          Delete repeated leads ({safe.length})
        </Button>
        {!!d.length && (
          <details>
            <summary>Review possible duplicates</summary>
            {d.map((x) => (
              <p key={x.id}>
                {x.name} #{x.id} · Keep #{x.keep} ·{" "}
                {x.safe ? "Move copy to Trash" : "Manual review"}
              </p>
            ))}
          </details>
        )}
      </section>
    </>
  );
}
export function Method({ state, set }) {
  return (
    <section className="card pad upgrade">
      <h2>Open new conversations</h2><p role="status">Contact engine {state.contactEngine || "version unavailable"} · {state.entryMode==="add"?"New contact only":"Direct mode"}</p>
      <div className="flex">
        {["direct", "add"].map((m) => (
          <Button
            key={m}
            className={(state.entryMode || "direct") === m ? "dark" : ""}
            disabled={!!state.campaign || state.checking}
            action={async () => {
              if (
                m === "add" &&
                !(await ask(
                  "Add opted-in campaign contacts to WhatsApp by name and number? They may sync to your devices. Missing controls or unverifiable numbers stop the send.",
                ))
              )
                return;
              await api("webMode", { mode: m });
              set(await api("webStatus", {}));
            }}
          >
            {m === "direct" ? "Open number directly" : "New chat → New contact"}
          </Button>
        ))}
      </div>
      <p>
        Direct opens the number through its WhatsApp chat. New chat → New contact
        fills the lead name, enters the phone number,
        waits for WhatsApp’s availability check before saving and only uses the
        composer after verification. This mode never falls back to a direct link.
      </p>
    </section>
  );
}
export function Legal() {
  return (
    <details className="card pad upgrade">
      <summary>About Scoutdesk · Privacy, terms & credits</summary>
      <h2>Scoutdesk 1.0</h2>
      <b>Built by Muhammad Aleem</b>
      <p>
        Web development, SEO and digital marketing ·
        https://aleemdev.vercel.app/
      </p>
      <p>
        © 2026 Muhammad Aleem. Third-party code, marks and services retain their
        respective rights and licenses. Scoutdesk is independent of WhatsApp and
        Meta.
      </p>
      <h3>Responsible use</h3>
      <p>
        Use only accounts you control and contacts you are authorized to
        process. Obtain permission before outreach, honor opt-outs and review AI
        claims. Do not send unsolicited bulk messages. Unsupported browser
        automation can fail or lead to account restrictions. Check provider
        rules before use.
      </p>
      <h3>Privacy and retention</h3>
      <p>
        The Windows profile stores leads, chat records, files, login sessions
        and configuration locally. Linked services process messages. Configured
        AI providers may receive conversations, notes and training material.
        Contact creation may sync to other devices. Avoid sensitive data.
        Restrict access and review provider policies before enabling AI.
      </p>
      <p>
        Trash is reversible until purged. Logs, suppression records, backups and
        linked provider copies can remain. Uninstalling leaves local data in the
        user profile. Contact your workspace administrator for correction,
        export or deletion requests.
      </p>
      <h3>Limitations</h3>
      <p>
        Verify important replies and delivery. Service availability, account
        access and AI accuracy are not guaranteed. Mandatory rights remain
        unaffected. These default notices require review for your business and
        location.
      </p>
    </details>
  );
}
export function Alerts({ settings = false }) {
  const desk = window.scoutDesktop;
  const [enabled, E] = useState(null),
    [msg, M] = useState("");
  useEffect(() => {
    if (!desk?.alerts) return;
    let live = true;
    desk
      .alerts("status")
      .then(async (v) => {
        if (!live) return;
        if (v === null && !settings) {
          const ok = await ask(
            "Allow Scoutdesk to show desktop notifications for customer handovers and due reminders? You can change this in Settings.",
          );
          v = await desk.alerts(ok ? "on" : "off");
        }
        E(v);
      })
      .catch((e) => M(e.message));
    return () => {
      live = false;
    };
  }, []);
  if (!settings || !desk?.alerts) return null;
  return (
    <section className="card pad upgrade">
      <h2>Desktop notifications</h2>
      <p>
        Handovers and reminders on this Windows account. Customer details stay
        off the lock screen.
      </p>
      <div className="flex">
        <Button
          action={async () => {
            E(await desk.alerts(enabled ? "off" : "on"));
            M("");
          }}
        >
          {enabled ? "Disable" : "Enable"} notifications
        </Button>
        <Button
          disabled={!enabled}
          action={async () => {
            if (!(await desk.alerts("test")))
              throw Error("Windows notifications unavailable");
            M(
              "Test requested. If hidden, check Windows notification settings and Do not disturb.",
            );
          }}
        >
          Test notification
        </Button>
      </div>
      <small>{msg}</small>
    </section>
  );
}
