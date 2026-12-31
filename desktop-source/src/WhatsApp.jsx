import {Icon as CloseGlyph721} from "./ui"
import {Method} from "./Upgrade"
import { Checkpoint, Memory } from "./Continuity";
import { Outcomes, Diagnostics } from "./Monitor";
import { ask } from "./popup";
import { Glyph } from "./Home";
import React, { useEffect, useState } from "react";
import { api, vcf, csv } from "./lib";
import { Button, Modal } from "./ui";

const contactTone = (status = "") =>
  status === "Paused"
    ? "paused"
    : status === "Stopped"
      ? "stopped"
      : status.includes("Skipped") || status.includes("Not on WhatsApp")
        ? "skipped"
        : status === "Attempt needs review"
          ? "paused"
          : status.startsWith("Watching")
            ? "watching"
            : status.startsWith("Message visible")
              ? "visible"
              : status === "Opening chat" || status.startsWith("Preparing")
                ? "active"
                : "queued";

export function WebPanel({ pane,Pane,app, ids, clear, selectEligible, eligibleCounts }) {
  const { cfg, leads } = app.data;
  const missing = app.data.replySetup || [];
  const canAutoReply = cfg.AI !== "Off" && !missing.length;
  const defaultOpeningMessage = "Hello, this is Zylvoo. We help growing organizations improve business operations with Business software, AI integration and automation, ERP, HRMS, retail POS, school management, custom software and websites. Would a brief overview of our solution areas be useful?";
  const [state, set] = useState({
      ready: false,
      running: false,
      reviewRequired: null,
      logs: [],
      contacts: [],
      watching: [],
      daily: app.data.whatsappDaily,
      progress: {
        total: 0,
        visible: 0,
        queued: 0,
        paused: 0,
        skipped: 0,
        watching: 0,
      },
    }),
    [intro, first] = useState(true),
    [auto, follow] = useState(canAutoReply),
    [batchSize, setBatchSize] = useState(30),
    [campaignDelayValue, setCampaignDelayValue] = useState(
      app.data.settings.whatsappCampaignDelayValue || 30,
    ),
    [campaignDelayUnit, setCampaignDelayUnit] = useState(
      app.data.settings.whatsappCampaignDelayUnit || "seconds",
    );
  const [notice, setNotice] = useState("");
  const [followupReview, setFollowupReview] = useState(null);
  const [text, edit] = useState(
    app.data.settings.whatsappOpeningMessage?.startsWith("Hello, this is the Zylvoo team. We help growing organizations improve business operations with software, AI automation and connected workflows.") ? defaultOpeningMessage : app.data.settings.whatsappOpeningMessage || defaultOpeningMessage,
  );
  useEffect(() => {
    let gone = false,
      timer;
    async function check() {
      try {
        const r = await api("webStatus", {});
        if (!gone) set(r);
      } catch (e) {
        if (!gone) set((old) => ({ ...old, error: e.message }));
      } finally {
        if (!gone) timer = setTimeout(check, 3000);
      }
    }
    check();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);
  async function command(name, id, options = {}) {
    if (name === "webOpen" && window.scoutDesktop) app.go(13);
    await api(name, { ...options, ...(id === undefined ? {} : { id }) });
    set(await api("webStatus", {}));
  }
  async function startCampaign() {
    let chosen = ids;
    if (!chosen.length) chosen = selectEligible(intro, batchCount);
    if (!chosen.length) {
      if (intro && dailyRemaining < 1)
        throw Error(
          "The daily first-contact allowance is used. Try again tomorrow.",
        );
      const optedIn = leads.filter(
        (lead) =>
          lead.waOK &&
          !lead.sample &&
          lead.stage !== "Blocked" &&
          !lead.signal?.held,
      );
      const held = leads.filter(
        (lead) => lead.waOK && !lead.sample && lead.signal?.held,
      );
      if (!optedIn.length && held.length)
        throw Error(
          "All opted-in contacts are on human hold. Review and release them in Handovers before selecting a campaign.",
        );
      throw Error("Confirm consent in Leads and choose new, uncontacted recipients.");
    }
    if (chosen.length > 30)
      throw Error("Run up to 30 contacts per batch. Clear some selections.");
    if (chosen.length > batchCount)
      throw Error(
        `${chosen.length} contacts are selected, but the batch size is ${batchCount}. Adjust the selection or batch size.`,
      );
    if (intro && chosen.length > dailyRemaining)
      throw Error(
        `Only ${dailyRemaining} first-contact message${dailyRemaining === 1 ? "" : "s"} remain in today's allowance.`,
      );
    const currentState = await api("state");
    if (currentState.login)
      throw Error("Your Scoutdesk session expired. Sign in and try again.");
    const currentLeads = currentState.leads || [],
      currentIds = new Set(currentLeads.map((lead) => lead.id)),
      missing = chosen.filter((id) => !currentIds.has(id));
    if (missing.length)
      throw Error(
        "A selected lead is no longer available. Refresh and reselect.",
      );
    let skipped = [];
    if (intro) {
      skipped = currentLeads
        .filter((lead) => chosen.includes(lead.id) && lead.webAttempted)
        .map((lead) => lead.name);
      if (skipped.length) {
        const attemptedIds = new Set(
          currentLeads
            .filter((lead) => chosen.includes(lead.id) && lead.webAttempted)
            .map((lead) => lead.id),
        );
        chosen = chosen.filter((id) => !attemptedIds.has(id));
      }
      if (!chosen.length)
        throw Error(
          "All selected contacts already have a first-contact attempt. Select new opted-in contacts; Scoutdesk will not resend to previous contacts.",
        );
    }
    const runAuto = auto && canAutoReply;
    if (!intro && !canAutoReply)
      throw Error(
        "Watch-only mode needs an AI provider, business details and a human follow-up contact in Settings.",
      );
    if (!intro && !runAuto)
      throw Error(
        "Enable AI replies to run in watch-only mode, or enable the opening message.",
      );
    if (auto && !canAutoReply) {
      follow(false);
    }
    if (!state.ready) {
      await command("webOpen");
      setNotice(
        "WhatsApp Web opened. Finish QR login, then select Start campaign again. Nothing is sent until you review and approve.",
      );
      return;
    }
    const preview = await api("webPreview", {
      ids: chosen,
      intro,
      auto: runAuto,
      text,
      campaignDelayValue,
      campaignDelayUnit,
    });
    setNotice("");
    app.show(
      "review",
      {},
      {
        ...preview,
        skipped: [...new Set([...skipped, ...(preview.skipped || [])])],
        onStarted: clear,
      },
    );
  }
  async function runAgain(runId) {
    if (!state.ready) {
      await command("webOpen");
      setNotice(
        "WhatsApp Web opened. Finish QR login, then choose Run again. Contacts with any previous attempt will not be sent again.",
      );
      return;
    }
    const preview = await api("webResumePreview", { runId });
    setNotice("");
    app.show("review", {}, { ...preview, onStarted: clear });
  }
  const daily = state.daily ||
      app.data.whatsappDaily || {
        used: 0,
        limit: app.data.settings.whatsappDailyLimit,
        remaining: app.data.settings.whatsappDailyLimit,
      },
    dailyLimit = Math.max(1, Number(daily.limit) || 1),
    dailyUsed = Math.min(dailyLimit, Math.max(0, Number(daily.used) || 0)),
    dailyRemaining = Math.max(
      0,
      Number(daily.remaining ?? dailyLimit - dailyUsed) || 0,
    ),
    eligibleCount = intro ? eligibleCounts.opening : eligibleCounts.watch,
    selectableCount = Math.min(30, eligibleCount, intro ? dailyRemaining : 30),
    batchCount = Math.min(selectableCount, Math.max(1, Number(batchSize) || 1)),
    selectionTooLarge = ids.length > batchCount,
    progress = state.progress || {
      total: 0,
      visible: 0,
      queued: 0,
      paused: 0,
      skipped: 0,
      watching: 0,
    };
  useEffect(() => {
    if (selectableCount > 0)
      setBatchSize((current) => Math.min(current, selectableCount));
  }, [selectableCount]);
  return (
    <>
      {app.data.leads?.[0] && (
        <div id="list" className="wa-legacy-list">
          <button
            type="button"
            aria-label="WhatsApp"
            title="WhatsApp"
            className="sdIcon"
            onClick={() => app.show("wa", app.data.leads[0])}
          >
            WhatsApp
          </button>
          <button
            type="button"
            aria-label="Export CSV"
            onClick={() => csv(app.data.leads)}
          >
            Export CSV
          </button>
        </div>
      )}
      <section className="hero7">
        <div><small>MESSAGING</small><h1>WhatsApp inbox</h1><span className="signal7" data-on={!!state.ready}>{state.campaign?"Campaign active":state.listening?"AI listening":state.ready?"Connected":"Link WhatsApp"}</span> <span>{state.queued||0} pending · {state.replies||0} AI replies</span></div>
        <div className="flex">
        <button onClick={()=>app.show("book")}>Import Excel</button>
        <Button className="dark" action={()=>command("webOpen")}>{state.ready?"Open live view":"Connect WhatsApp Web"}</Button></div>
      </section>
      <nav className="tabs7" aria-label="WhatsApp sections">{["Campaign","Recipients","Activity","AI inbox","Reports"].map(t=><button type="button" key={t} aria-pressed={pane===t} onClick={()=>Pane(t)}>{t}{t==="Recipients"?" · "+ids.length:t==="Activity"&&state.running?" •":""}</button>)}</nav>
      {pane==="Recipients"&&<div className="tools7"><button onClick={()=>vcf(leads)}>Export contacts</button><button className="dark" onClick={()=>Pane("Campaign")}>Review campaign →</button></div>}
      {pane==="Reports"&&<Outcomes app={app}/>}
      <div hidden={pane!=="AI inbox"}><Button action={()=>command("webClose")} aria-label="Close browser" title="Close browser"><CloseGlyph721 name="clear" /></Button>
      <section className="card pad inboxControl">
        <div className="flex">
          <h2>Always-on AI inbox</h2>
          <span className={"lamp " + (state.listening ? "online" : "")}>
            {state.inbox
              ? state.listening
                ? state.campaign ? "Opening pass · replies queued" : "Listening for customers"
                : "Waiting for WhatsApp"
              : state.armed
                ? "Reconnect required"
                : "Off"}
          </span>
        </div>
        <p>
          Answer direct messages from verified leads. Unknown senders need review in Leads. Uses your approved business details. No campaign
          needed. Use a dedicated business account. Your AI provider receives
          customer text.
        </p>
        {state.campaignStatus === "completed" && state.inbox && (
          <p role="status">
            Batch finished. Previous chats remain monitored. You can start
            another batch.
          </p>
        )}
        <div className="flow61">
          {[
            ["Provider", cfg.AI, cfg.AI !== "Off"],
            [
              "Business setup",
              missing.length ? missing.join(", ") : "Ready",
              !missing.length,
            ],
            [
              "WhatsApp Web",
              state.ready ? "Connected" : "Link account",
              state.ready,
            ],
            [
              "Auto replies",
              state.listening
                ? "Listening"
                : state.armed
                  ? "Reconnecting"
                  : "Disabled",
              state.listening,
            ],
          ].map(([k, v, ok]) => (
            <div key={k} data-ok={!!ok}>
              <small>{k}</small>
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <Diagnostics app={app} state={state} />
        {state.warning && (
          <p role="alert" className="error">
            {state.warning}
          </p>
        )}
        <div className="flex">
          <div className="sdRadar">
            <span>
              <small>Browser</small>
              <b>{state.engine || "Desktop"}</b>
            </span>
            <span>
              <small>Inbox monitor</small>
              <b>
                {!state.listening
                  ? state.armed ? "Reconnecting" : "Off"
                  : state.observing
                    ? "Live + periodic"
                    : "Periodic"}
              </b>
            </span>
            <span>
              <small>Last UI change</small>
              <b>
                {state.lastChange
                  ? new Date(state.lastChange).toLocaleTimeString()
                  : "—"}
              </b>
            </span>
            <span>
              <small>Pending chats</small>
              <b>{state.queued || 0}</b>
            </span>
          </div>
          {missing.length > 0 && app.can("settings") && (
            <button className="dark" onClick={() => app.go(5)}>
              Complete setup
            </button>
          )}
          <Button
            className="dark"
            disabled={!(state.armed || state.inbox) && (!state.ready || !canAutoReply)}
            action={async () => {
              if (
                !(state.armed || state.inbox) &&
                !(await ask(
                  "Enable automatic replies for new direct chats on this linked account? Unknown senders need review in Leads. Monitoring resumes when Scoutdesk restarts. Use only a dedicated business account.",
                ))
              )
                return;
              await api("webInbox", { enabled: !(state.armed || state.inbox) });
              set(await api("webStatus", {}));
            }}
          >
            {(state.armed || state.inbox) ? "Disable AI inbox" : "Enable AI inbox"}
          </Button>
          <Button
            disabled={
              state.campaign ||
              (state.running && !state.listening) ||
              !canAutoReply
            }
            action={async () => {
              if (
                !(await ask(
                  "Check up to 30 recent chats? This may mark them read and send an AI reply only after matching the previous outgoing message. No openings are resent.",
                ))
              )
                return;
              const result = await api("webCheckReplies", {});
              set(await api("webStatus", {}));
              setNotice(
                result.queued
                  ? `Reply check started for ${result.queued} recent conversations.`
                  : "Reply check complete · no recent monitored conversations.",
              );
            }}
          >
            <Glyph n={3} />
            Check replies now
          </Button>
          {!window.scoutDesktop && "Notification" in window && (
            <Button
              action={async () => {
                const permission = await Notification.requestPermission();
                if (permission !== "granted")
                  throw Error("Allow notifications in browser settings.");
                await app.finish("Desktop alerts enabled");
              }}
            >
              Enable desktop alerts
            </Button>
          )}
          <button onClick={() => app.go(8)}>View handovers</button>
        </div>
        <p>
          {missing.length
            ? "Complete Settings · " + missing.join(", ")
            : !state.ready
              ? "Connect WhatsApp Web above and scan the QR code."
              : `Keep Scoutdesk running and leave WhatsApp linked. ${
                  state.lastCheck
                    ? "Last reply check " +
                      new Date(state.lastCheck).toLocaleString() +
                      ". "
                    : ""
                }Saved chats · ${state.archivedChats||0}. The inbox checks known leads one at a time. Older unanswered messages may need review.`}
        </p>
      </section>
      </div>
      <div hidden={pane!=="Activity"}>
      <section className="card wa-status-card">
        <div className="wa-status-header">
          <div>
            <small className="wa-status-eyebrow">WHATSAPP WEB</small>
            <h2>Connection and campaign activity</h2>
            <p>
              One approved queue runs contact-by-contact. “Visible in chat” does
              not confirm delivery.
            </p>
          </div>
          <div className="wa-status-actions">
            <span className={"badge " + (state.ready ? "" : "warn")}>
              {state.ready ? "Connected" : "Login required"}
            </span>
            <span className={"badge " + (state.running ? "run-active" : "")}>
              {state.campaign
                ? "Campaign active"
                : state.listening
                  ? "Inbox listening"
                  : "Idle"}
            </span>
            <Button
              className="dark"
              disabled={!state.running && !state.armed}
              action={() => command("webStop")}
            >
              Stop all
            </Button>
          </div>
        </div>
        <Checkpoint state={state} command={command} again={runAgain} />
        {state.error && (
          <p className="error wa-status-error" role="alert">
            {state.error}
          </p>
        )}
        {state.reviewRequired && (
          <div className="wa-review-gate" role="alert">
            <div>
              <b>Review WhatsApp dialog · {state.reviewRequired.name}</b>
              <p>{state.reviewRequired.reason}</p>
              <small>
                Review the prompt in the WhatsApp browser. If you approve
                acknowledging it, choose the button below; Scoutdesk will only
                click one visible OK/Okay button after your action. Otherwise,
                resolve it manually. Remaining contacts will continue after
                review.
              </small>
            </div>
            <div className="wa-review-actions">
              <Button
                className="dark"
                disabled={!state.running}
                action={() => command("webContinue")}
              >
                {state.reviewRequired.canAcknowledge
                  ? "Acknowledge OK & continue"
                  : "Continue remaining contacts"}
              </Button>
              {state.reviewRequired.canAcknowledge &&
                state.reviewRequired.unavailableCandidate && (
                  <Button
                    disabled={!state.running}
                    action={() =>
                      command("webContinue", undefined, {
                        applyToUnavailable: true,
                      })
                    }
                  >
                    Do this for all unavailable numbers this run
                  </Button>
                )}
            </div>
          </div>
        )}
        {!!state.followups?.length && (
          <div className="wa-followup-queue">
            <div className="wa-run-heading">
              <h3>Campaign follow-ups · {state.followups.length}</h3>
              <span>Review required · never sent automatically</span>
            </div>
            <p>
              Follow-ups are only queued after a confirmed opening message.
              Review is unavailable while a WhatsApp run or always-on inbox is
              active, to prevent chat conflicts. Review will reopen the WhatsApp
              session if it was closed.
            </p>
            {state.followups.map((item) => (
              <div className="wa-contact-row" key={item.id}>
                <div className="wa-contact-details">
                  <b>{item.name}</b>
                  <small>+{item.phone}</small>
                </div>
                <div className="wa-contact-state">
                  <span
                    className={
                      "wa-state-pill " + (item.due ? "active" : "queued")
                    }
                  >
                    {item.due
                      ? "Due for review"
                      : "Due " + new Date(item.dueAt).toLocaleString()}
                  </span>
                </div>
                <Button
                  className="dark"
                  disabled={!item.due || state.running || state.inbox}
                  action={async () => {
                    const review = await api("webFollowupReview", {
                      id: item.id,
                    });
                    setFollowupReview(review);
                  }}
                >
                  Review message
                </Button>
              </div>
            ))}
          </div>
        )}
        {state.running && (
          <p role="status">
            <b>
              {state.auto
                ? "AI conversation handling active"
                : "Opening messages only"}
            </b>{" "}
            · {state.progress?.watching || 0} watching · {state.replies || 0} AI
            replies ·{" "}
            {state.lastCheck
              ? "Last check " + new Date(state.lastCheck).toLocaleTimeString()
              : "Connecting…"}
          </p>
        )}
        <div className="wa-daily">
          <div className="wa-daily-heading">
            <div>
              <b>Daily opening allowance</b>
              <small>Local calendar day · opening messages only</small>
            </div>
            <strong>
              {dailyUsed} / {dailyLimit}
            </strong>
          </div>
          <progress
            max={dailyLimit}
            value={dailyUsed}
            aria-label="First-contact messages used today"
          />
          <small>{daily.remaining ?? dailyLimit - dailyUsed} remaining</small>
        </div>
        {progress.total ? (
          <div className="wa-run-details">
            <div className="wa-run-heading">
              <h3>Latest run · {progress.total} selected</h3>
              <span>
                {state.campaign
                  ? "Processing queue"
                  : state.campaignStatus === "stopped"
                    ? "Stopped · inspect and resume remaining contacts"
                    : "Run finished"}
              </span>
            </div>
            <div className="wa-progress-metrics">
              <div>
                <b>{progress.visible}</b>
                <small>Opening visible</small>
              </div>
              <div>
                <b>{progress.queued}</b>
                <small>Queued</small>
              </div>
              <div>
                <b>{progress.watching}</b>
                <small>Watching</small>
              </div>
              <div>
                <b>{progress.paused}</b>
                <small>Paused</small>
              </div>
              <div>
                <b>{progress.skipped}</b>
                <small>Number unavailable</small>
              </div>
            </div>
            <div className="wa-contact-list">
              {state.contacts.map((contact) => {
                const status = contact.status || "Queued";
                return (
                  <div className="wa-contact-row" key={contact.id}>
                    <div className="wa-contact-details">
                      <b>{contact.name}</b>
                      <small>+{contact.phone}</small>
                    </div>
                    <div className="wa-contact-state">
                      <span className={"wa-state-pill " + contactTone(status)}>
                        {status}
                      </span>
                      {contact.reader && <small>{contact.reader}</small>}
                      {contact.reason && (
                        <small className="wa-contact-reason">
                          {contact.reason}
                        </small>
                      )}
                    </div>
                    {state.watching.includes(contact.id) && (
                      <Button action={() => command("claim", contact.id)}>
                        Take over
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="wa-status-empty">
            {state.stoppedRuns?.length
              ? "Connect the same account and review the remaining contacts before resuming."
              : "No campaign has run yet. Connect WhatsApp Web, then review and approve a run below."}
          </p>
        )}
        <details className="wa-activity">
          <summary>Recent activity · {state.logs.length}</summary>
          <div className="wa-activity-list" role="log" aria-live="polite">
            {state.logs.length ? (
              state.logs.map((entry, index) => <div key={index}>{entry}</div>)
            ) : (
              <small>No recent WhatsApp activity.</small>
            )}
          </div>
        </details>
      </section>
      </div>
      <div hidden={pane!=="Campaign"}>
      <div className="brief7"><div><b>{eligibleCount} eligible</b><span>Eligible leads</span></div><div><b>{dailyRemaining} remaining</b><span>Daily openings</span></div><div><b>{ids.length||"Auto"}</b><span>Recipient selection</span></div><button onClick={()=>Pane("Recipients")}>Choose recipients</button></div>
      {state.resumeAvailable&&<button onClick={()=>Pane("Activity")}>Resume stopped campaign · {state.resumeCount} remaining →</button>}
      <section className="card pad" id="campaign-plan">
        <Method state={state} set={set}/><h2>Campaign setup</h2>
        <label>
          <input
            type="checkbox"
            checked={intro}
            onChange={(e) => {
              first(e.target.checked);
              if (!e.target.checked && canAutoReply) follow(true);
            }}
          />
          Send the same company-wide opening message to each approved contact
        </label>
        {intro && (
          <>
            <textarea
              aria-label="Opening message"
              maxLength={1500}
              value={text}
              onChange={(e) => edit(e.target.value)}
            />
            <div className="wa-opening-actions">
              <Button
                action={async () => {
                  await api("settingsSave", {
                    ...app.data.settings,
                    whatsappOpeningMessage: text,
                  });
                  await app.refresh();
                  setNotice("Opening message saved for future campaigns.");
                }}
                disabled={!app.can("settings") || !text.trim()}
              >
                Save opening message
              </Button>
              {app.data.settings.whatsappOpeningMessage && (
                <Button
                  action={async () => {
                    await api("settingsSave", {
                      ...app.data.settings,
                      whatsappOpeningMessage: "",
                    });
                    edit(defaultOpeningMessage);
                    await app.refresh();
                    setNotice("Saved opening message reset to the default.");
                  }}
                  disabled={!app.can("settings")}
                >
                  Reset saved message
                </Button>
              )}
            </div>
            <div className="wa-batch-selector">
              <label>
                Delay between leads
                <input
                  type="number"
                  min="1"
                  max="1440"
                  step="1"
                  value={campaignDelayValue}
                  onChange={(event) =>
                    setCampaignDelayValue(
                      event.target.value === ""
                        ? ""
                        : Number(event.target.value),
                    )
                  }
                />
              </label>
              <label>
                Time unit
                <select
                  value={campaignDelayUnit}
                  onChange={(event) => setCampaignDelayUnit(event.target.value)}
                >
                  <option value="seconds">Seconds</option>
                  <option value="minutes">Minutes</option>
                  <option value="hours">Hours</option>
                </select>
              </label>
              <Button
                action={async () => {
                  await api("settingsSave", {
                    ...app.data.settings,
                    whatsappCampaignDelayValue: campaignDelayValue,
                    whatsappCampaignDelayUnit: campaignDelayUnit,
                  });
                  await app.refresh();
                  setNotice("Campaign delay setting saved.");
                }}
                disabled={
                  !app.can("settings") ||
                  !Number.isInteger(Number(campaignDelayValue)) ||
                  Number(campaignDelayValue) < 1 ||
                  Number(campaignDelayValue) > 1440
                }
              >
                Save delay
              </Button>
            </div>
            {!app.can("settings") && (
              <small>Ask an administrator to save the shared message.</small>
            )}
          </>
        )}
        <br />
        <label>
          <input
            type="checkbox"
            checked={auto && canAutoReply}
            disabled={!canAutoReply}
            onChange={(e) => follow(e.target.checked)}
          />
          Automatically reply to new messages · AI {cfg.AI}
        </label>
        {!canAutoReply && (
          <small className="field-note">
            Opening only. Complete Settings to enable AI replies. Missing{" "}
            {missing.join(", ") || "AI provider"}.
          </small>
        )}
        <div className={auto && canAutoReply ? "wa-reply-mode on" : "wa-reply-mode"} role="status">
          <b>{auto && canAutoReply ? "Customer replies are enabled" : "This run sends opening messages only"}</b>
          <span>
            {auto && canAutoReply
              ? "New eligible replies will be sent to the configured AI model. Check AI Control Center for provider errors and handovers."
              : "Turn on automatic replies above to answer customers during this campaign. The separate Background AI inbox setting controls monitoring outside a campaign."}
          </span>
        </div>
        <p>
          Watch-only and automatic replies require an AI provider. If AI is Off,
          an opening-message run can continue without auto-replies and the
          review will say so. Automated messaging can lead to WhatsApp account
          restrictions. Only select opted-in contacts. Runs are limited to 30
          contacts and require your approval before sending. Contacts on human
          hold must be reviewed in Handovers before they can be selected.
        </p>
        <div className="wa-batch-selector">
          <label>
            Eligible contacts to select
            <input
              type="number"
              min="1"
              max={Math.max(1, selectableCount)}
              value={batchSize}
              disabled={!selectableCount}
              onChange={(event) => {
                const value = Number(event.target.value);
                setBatchSize(
                  Math.min(30, Math.max(1, Number.isFinite(value) ? value : 1)),
                );
              }}
            />
          </label>
          <div>
            <b>{eligibleCount} eligible in the current list</b>
            {intro&&<div><p>{eligibleCounts.missingConsent} need consent · {eligibleCounts.unavailable} unavailable · {eligibleCounts.prior} previous chats or attempts · {eligibleCounts.filtered} filtered out</p>
              {eligibleCounts.needCheck+eligibleCounts.missingConsent>0&&<button type="button" onClick={()=>app.go(1)}>Review consent</button>}</div>}
            <small>
              {intro
                ? `${dailyRemaining} first-contact message${dailyRemaining === 1 ? "" : "s"} available today`
                : "Daily first-contact limit does not apply in watch-only mode"}
            </small>
            <small>Maximum 30 contacts per run.</small>
          </div>
        </div>
        <div className="flex">
          <div className="flex">
            <b>{ids.length} selected</b>
            <button
              onClick={() => selectEligible(intro, batchCount)}
              disabled={!batchCount}
            >
              Select {batchCount} eligible
            </button>
            <button onClick={clear}>Clear selection</button>
          </div>
          <Button
            className="dark"
            disabled={
              state.campaign ||
              selectionTooLarge ||
              (!ids.length && !batchCount)
            }
            action={startCampaign}
          >
            Start campaign
          </Button>
        </div>
        {selectionTooLarge && (
          <p className="wa-selection-warning" role="alert">
            {ids.length} contacts are selected, but this batch allows{" "}
            {batchCount}. Reduce the selection or increase the size within the
            available limit.
          </p>
        )}
        {notice && (
          <p className="pad" role="status">
            {notice}
          </p>
        )}
      </section>
      </div>
      {followupReview && (
        <Modal
          title={"Review follow-up · " + followupReview.name}
          close={() => setFollowupReview(null)}
        >
          <p>
            Verify the chat has no reply and review this exact text. It will
            only be sent after you approve it below.
          </p>
          <pre className="wa-followup-preview">{followupReview.body}</pre>
          <div className="flex">
            <Button
              className="dark"
              action={async () => {
                await api("webFollowupSend", {
                  token: followupReview.token,
                });
                setFollowupReview(null);
                set(await api("webStatus", {}));
                await app.refresh();
                setNotice("Reviewed follow-up sent.");
              }}
            >
              Approve and send
            </Button>
            <Button action={() => setFollowupReview(null)}>Cancel</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
export function WebDialog({ app, type, lead, extra }) {
  const [inbox, enable] = useState(!!extra?.auto);
  if (type === "history")
    return (
      <Modal title={lead.name} close={app.close}>
        <Memory lead={lead} app={app} />
        <p>Outgoing messages shown here may still be awaiting delivery.</p>
        <Button
          action={async () => {
            await api("claim", { id: lead.id });
            app.close();
          }}
        >
          Take over
        </Button>
        <div className="scroll">
          {extra.length ? (
            extra.map((m, i) => (
              <div key={i}>
                <small>
                  {m.role} · {new Date(m.at).toLocaleString()}
                </small>
                <pre>{m.body}</pre>
              </div>
            ))
          ) : (
            <p>No recorded messages.</p>
          )}
        </div>
      </Modal>
    );
  if (type === "review")
    return (
      <Modal
        title={
          extra.resumeCampaignId ? "Resume stopped campaign" : "Approve Web run"
        }
        close={app.close}
      >
        <p>
          Verify the saved message and remaining recipients. Earlier attempts,
          including uncertain sends, will not be repeated. Automated use may
          cause account restrictions.
        </p>
        {extra.checkpoint && (
          <p className="sdCheckpoint">
            Campaign #{extra.checkpoint.id} · {extra.list.length} eligible now ·{" "}
            {extra.deferred} deferred by the daily limit. Start with{" "}
            {extra.list[0].name}.
          </p>
        )}
        {extra.skipped?.length > 0 && (
          <p role="status">
            Skipped after current eligibility checks: {extra.skipped.join(", ")}
            . No opening messages will be resent. Only the recipients listed
            below receive campaign openings.
          </p>
        )}
        <b>
          {extra.auto
            ? "AI replies enabled. Recent monitored text goes to the configured model until stopped."
            : "Opening messages only. Monitoring will stop after sending."}
        </b>
        {extra.inboxAlready ? (
          <p>
            The independent inbox is already active. It will continue answering
            new direct messages.
          </p>
        ) : (
          extra.auto && (
            <label>
              <input
                type="checkbox"
                checked={inbox}
                onChange={(e) => enable(e.target.checked)}
              />{" "}
              Also enable the always-on AI inbox for new direct messages outside
              this campaign. It resumes after restart. Use a dedicated business
              account. Manage it separately in WhatsApp.
            </label>
          )
        )}
        <div className="scroll">
          {extra.intro&&<p>{extra.method==="add"?"Save contacts in WhatsApp before sending":"Direct number opening"} · {(extra.delayMs||0)/1000}s between contacts</p>}
          {extra.list.map((t) => (
            <pre key={t.id}>
              {t.name} · +{t.phone}
              {"\n"}
              {extra.intro ? t.body : "Watch new messages only"}
            </pre>
          ))}
        </div>
        <Button
          className="dark"
          action={async () => {
            await api("webStart", { token: extra.token, inbox });
            extra.onStarted?.();
            app.go(2);
            await app.finish(
              extra.auto ? "AI monitoring started" : "Opening messages only",
            );
          }}
        >
          {extra.resumeCampaignId ? "Approve and resume" : "Approve and start"}
        </Button>
      </Modal>
    );
  return <Workbook app={app} />;
}
function Workbook({ app }) {
  const [file, choose] = useState(null),
    [sheet, set] = useState(null),
    [verify, confirm] = useState(false),
    [result, report] = useState(null);
  async function preview() {
    if (!file || file.size > 1000000)
      throw Error("Choose an Excel file under 1 MB");
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    set(await api("book", { data }));
  }
  return (
    <Modal
      title={
        result
          ? "Imported " + result.added + " customers"
          : sheet
            ? "Review " + sheet.rows.length + " rows"
            : "Import customers"
      }
      close={app.close}
    >
      {result ? (
        <>
          <p>
            No messages sent. Only contacts with verified WhatsApp opt-in and
            evidence can be selected for a campaign.
          </p>
          <pre>{result.errors.join("\n") || "No skipped rows"}</pre>
          <button
            onClick={() => {
              app.close();
              setTimeout(
                () =>
                  document
                    .getElementById("campaign-plan")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" }),
                0,
              );
            }}
          >
            Continue to campaign setup
          </button>
        </>
      ) : !sheet ? (
        <>
          <p>
            Choose a trusted .xlsx file with Name and Phone headers. Include
            country codes and up to 500 rows.
          </p>
          <a href="/contacts.xlsx" download="Contacts.xlsx">
            Download Excel template ↓
          </a>
          <input
            id="xlsx"
            type="file"
            accept=".xlsx"
            onChange={(e) => choose(e.target.files[0])}
          />
          <Button className="dark" action={preview}>
            Preview rows
          </Button>
        </>
      ) : (
        <>
          <p>
            Existing numbers are skipped. OptIn must say Yes and Evidence must
            be filled.
          </p>
          <div className="scroll">
            {sheet.rows.map((r) => (
              <div className="line" key={r.row}>
                <div>
                  {r.row} · {r.name} · {r.phone}
                  <br />
                  <small>
                    {r.issue || (r.waOK ? "Opt-in · " + r.notes : "Store only")}
                  </small>
                </div>
              </div>
            ))}
          </div>
          <label>
            <input
              type="checkbox"
              checked={verify}
              onChange={(e) => confirm(e.target.checked)}
            />
            I verified WhatsApp consent for the flagged opt-ins.
          </label>
          <br />
          <Button
            className="dark"
            action={async () => {
              report(
                await api("import", { token: sheet.token, confirm: verify }),
              );
              await app.refresh();
            }}
          >
            Import valid rows
          </Button>
        </>
      )}
    </Modal>
  );
}
