import {Rules} from "./Rules"
import {Maintenance} from "./Control"
import {Alerts,Legal} from "./Upgrade"
import { Background } from "./Continuity";
import React, { useState, useRef, useEffect } from "react";
import { api } from "./lib";
import { Button, Field, Icon } from "./ui";
import { DISPLAY_VERSION } from "./version";

export function Settings({ app }) {
  const [profile, update] = useState(app.data.settings),
    [notice, setNotice] = useState(""),
    [aiResult, setAiResult] = useState(""),
    [providerKey, setProviderKey] = useState(""),
    [providerChoice, setProviderChoice] = useState(app.data.cfg.AI === "OpenRouter" ? "OpenRouter" : app.data.cfg.AI === "Scoutdesk AI" ? "Scoutdesk AI" : "OpenRouter"),
    [providerModel, setProviderModel] = useState(app.data.cfg.openRouterModel || "openrouter/free"),
    [visionModel, setVisionModel] = useState(app.data.cfg.visionModel || ""),
    [visionEnabled, setVisionEnabled] = useState(!!app.data.cfg.visionAI),
    [visionStatus, setVisionStatus] = useState(""),
    [providerStatus, setProviderStatus] = useState(
      app.data.cfg.AI === "Off"
        ? "No provider is configured. Save an OpenRouter key, then test the connection."
        : `${app.data.cfg.AI} is configured; test the connection to verify access.`,
    ),
    [connecting, setConnecting] = useState(false);
  useEffect(() => {
    const bridge = window.scoutDesktop?.ai;
    if (!bridge?.provider) return;
    bridge.provider().then((value) => {
      if (value?.provider) setProviderChoice(value.provider);
      if (value?.model) setProviderModel(value.model);
      if (value?.visionModel) setVisionModel(value.visionModel);
      if (typeof value?.visualEnabled === "boolean") setVisionEnabled(value.visualEnabled);
    }).catch(() => {});
  }, []);
  const daily = app.data.whatsappDaily || {
    used: 0,
    limit: profile.whatsappDailyLimit,
    remaining: profile.whatsappDailyLimit,
  };
  const original = useRef(app.data.settings);
  async function saveProfile() {
    const latest = (await api("state")).settings;
    const changes = Object.keys(profile).filter(
      (k) => profile[k] !== original.current[k],
    );
    if (
      changes.some(
        (k) => latest[k] !== original.current[k] && latest[k] !== profile[k],
      )
    )
      throw Error(
        "These settings changed elsewhere. Reopen Settings and review the latest training before saving.",
      );
    const merged = { ...latest };
    for (const k of changes) merged[k] = profile[k];
    await api("settingsSave", merged);
    original.current = merged;
    update(merged);
  }
  const set = (key, value) => update((old) => ({ ...old, [key]: value }));
  const roleLabel = app.data.me.owner ? "Super admin" : "Team member";
  const managedAI = providerChoice === "Scoutdesk AI" && (app.data.cfg.scoutdeskAiAvailable || app.data.cfg.AI === "Scoutdesk AI");
  const canUseVision = managedAI || providerChoice === "OpenRouter";
  const jumpTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  return (
    <div className="ws-page ws-settings">
      <header className="ws-hero">
        <div className="ws-hero-copy">
          <span className="ws-eyebrow">Workspace · Settings</span>
          <h1>Settings</h1>
          <p>Manage your business profile, AI context, and outreach guardrails.</p>
        </div>
        <div className="ws-chips">
          <span className="ws-chip is-version">Version {DISPLAY_VERSION}</span>
          <span className="ws-chip">{roleLabel}</span>
          <span className="ws-chip">{app.data.me.name || "Local user"}</span>
          <span className="ws-chip is-accent">AI · {app.data.cfg.AI}</span>
        </div>
      </header>

      <nav className="ws-settings-nav" aria-label="Settings sections">
        <span>Jump to</span>
        <button type="button" onClick={() => jumpTo("settings-business")}>Business profile</button>
        <button type="button" onClick={() => jumpTo("settings-limits")}>Lead scores &amp; limits</button>
        <button type="button" onClick={() => jumpTo("settings-followup")}>Campaign follow-up</button>
        <button type="button" onClick={() => jumpTo("settings-connections")}>AI connection</button>
        <button type="button" onClick={() => jumpTo("settings-guardrails")}>Guardrails &amp; data</button>
      </nav>

      <section className="ws-block" id="settings-business">
        <div className="ws-block-head">
          <div>
            <span className="ws-kicker">Business profile</span>
            <h2>Profile, scoring &amp; outreach limits</h2>
          </div>
          <p>Changes stay on this PC and take effect when saved.</p>
        </div>
        <div className="settings-layout">
        <section className="card ws-profile-card">
          <h2>Admin and sender details</h2>
          <p>
            Used in drafts and business context. No messages send from here.
          </p>
          <div className="pair">
            <Field
              label="Admin name"
              maxLength={120}
              value={profile.adminName}
              onChange={(e) => set("adminName", e.target.value)}
            />
            <Field
              label="Sender name"
              maxLength={120}
              value={profile.senderName}
              onChange={(e) => set("senderName", e.target.value)}
            />
            <Field
              label="Business name"
              maxLength={180}
              value={profile.businessName}
              onChange={(e) => set("businessName", e.target.value)}
            />
            <Field
              label="Business type"
              maxLength={160}
              value={profile.businessType}
              onChange={(e) => set("businessType", e.target.value)}
            />
            <Field
              label="Business website"
              type="url"
              maxLength={500}
              value={profile.businessWebsite}
              onChange={(e) => set("businessWebsite", e.target.value)}
            />
            <Field
              label="Business email"
              type="email"
              maxLength={180}
              value={profile.businessEmail}
              onChange={(e) => set("businessEmail", e.target.value)}
            />
            <Field
              label="Business phone"
              maxLength={80}
              value={profile.businessPhone}
              onChange={(e) => set("businessPhone", e.target.value)}
            />
            <Field
              label="Human follow-up contact"
              maxLength={180}
              value={profile.humanContact}
              onChange={(e) => set("humanContact", e.target.value)}
            />
          </div>
          <small>
            This monitored contact is included when an AI reply hands a
            conversation to a person.
          </small>
          <label>
            Offer
            <textarea
              maxLength={1200}
              value={profile.offer}
              onChange={(e) => set("offer", e.target.value)}
            />
          </label>
          <label>
            Target audience
            <textarea
              maxLength={800}
              value={profile.targetAudience}
              onChange={(e) => set("targetAudience", e.target.value)}
            />
          </label>
          <label>
            Business details and approved facts for AI
            <textarea
              maxLength={4000}
              value={profile.businessInfo}
              onChange={(e) => set("businessInfo", e.target.value)}
            />
          </label>
          <small>
            Add verified services, service area, hours, pricing rules, and
            escalation guidance. Saved locally and applied immediately; do not
            enter API keys or passwords here.
          </small>
          <div className="flex">
            <Button
              className="dark"
              action={async () => {
                await saveProfile();
                await app.refresh();
                setNotice("Settings saved.");
              }}
            >
              Save business settings
            </Button>
            {notice && <span role="status">{notice}</span>}
          </div>
        </section>
        <div className="settings-side">
          <section className="card ws-limit-card" id="settings-limits">
            <h2>Lead scores</h2>
            {[
              ["replyScore", "Reply"],
              ["interestScore", "Interest or price"],
              ["hotScore", "Demo or purchase"],
            ].map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={profile[key]}
                  onChange={(e) => set(key, Number(e.target.value))}
                />
              </label>
            ))}
            <p>Staff requests always pause AI at any score.</p>
            <h2>WhatsApp outreach limit</h2>
            <p>
              Maximum first-contact messages per local calendar day. Only
              contacts with documented WhatsApp opt-in can be selected.
              Campaigns still require recipient/message review and approval.
            </p>
            <label>
              Daily first-contact limit · 1–30
              <input
                type="number"
                min="1"
                max="30"
                step="1"
                value={profile.whatsappDailyLimit}
                onChange={(e) =>
                  set(
                    "whatsappDailyLimit",
                    e.target.value === "" ? "" : Number(e.target.value),
                  )
                }
              />
            </label>
            <div className="settings-usage">
              <span>Used today</span>
              <b>
                {daily.used} / {profile.whatsappDailyLimit}
              </b>
            </div>
            <small>
              The cap applies to campaign opening messages. AI replies are
              separate and must follow your opt-in and handoff settings.
            </small>
            <div className="pad">
              <Button
                className="dark"
                action={async () => {
                  await saveProfile();
                  await app.refresh();
                  setNotice("Settings saved.");
                }}
              >
                Save limit
              </Button>
            </div>
          </section>
          <section className="card ws-followup-card" id="settings-followup">
            <h2>Campaign follow-up</h2>
            <p>
              Optionally prepare one follow-up after an approved campaign
              opening. It will be held for your review, only for opted-in
              selected contacts, and canceled when they reply or are blocked.
            </p>
            <label className="settings-followup-toggle">
              <input
                type="checkbox"
                checked={!!profile.whatsappFollowupEnabled}
                onChange={(event) =>
                  set("whatsappFollowupEnabled", event.target.checked)
                }
              />
              Enable one reviewed follow-up per campaign contact
            </label>
            <label>
              Wait after opening message · 1–720 hours
              <input
                type="number"
                min="1"
                max="720"
                step="1"
                value={profile.whatsappFollowupDelayHours}
                onChange={(event) =>
                  set(
                    "whatsappFollowupDelayHours",
                    event.target.value === "" ? "" : Number(event.target.value),
                  )
                }
              />
            </label>
            <label>
              Follow-up content
              <select
                value={profile.whatsappFollowupSource}
                onChange={(event) =>
                  set("whatsappFollowupSource", event.target.value)
                }
              >
                <option value="template">Saved template</option>
                <option value="ai">
                  AI draft from approved business facts
                </option>
              </select>
            </label>
            {profile.whatsappFollowupSource === "template" ? (
              <label>
                Follow-up message · same company-wide wording for all recipients
                <textarea
                  maxLength={1500}
                  value={profile.whatsappFollowupMessage}
                  onChange={(event) =>
                    set("whatsappFollowupMessage", event.target.value)
                  }
                />
              </label>
            ) : (
              <small>
                AI will draft from approved business facts when you review the
                due follow-up. It will not be sent until you approve the exact
                text.
              </small>
            )}
            <div className="pad">
              <Button
                className="dark"
                action={async () => {
                  await saveProfile();
                  await app.refresh();
                  setNotice("Campaign follow-up settings saved.");
                }}
              >
                Save follow-up settings
              </Button>
            </div>
          </section>
          <section className="card ws-connections-card" id="settings-connections">
            <h2>Connections</h2>
            {["AI", "Search", "Email", "WhatsApp"].map((key) => (
              <div className="line" key={key}>
                <div>{key}</div>
                <span className="badge">{app.data.cfg[key]}</span>
              </div>
            ))}
            <p>
              Business facts and the human follow-up contact are managed above
              and apply immediately. Provider credentials remain private.
            </p>
            <p>
              Choose Scoutdesk AI or connect your own OpenRouter account. On this
              desktop, your OpenRouter key is encrypted with Windows DPAPI and is
              sent only to OpenRouter for your requests.
            </p>
            <label className="settings-provider-select">
              AI provider
              <select
                value={providerChoice}
                onChange={async (event) => {
                  const next = event.target.value;
                  setProviderChoice(next);
                  if (next !== "Scoutdesk AI") return;
                  try {
                    await window.scoutDesktop?.ai?.saveProvider({ provider: "Scoutdesk AI" });
                    await app.refresh();
                    setProviderStatus("Scoutdesk AI is active.");
                  } catch (error) {
                    setProviderChoice("OpenRouter");
                    setProviderStatus("Provider was not changed: " + error.message);
                  }
                }}
              >
                <option value="Scoutdesk AI" disabled={!app.data.cfg.scoutdeskAiAvailable && app.data.cfg.AI !== "Scoutdesk AI"}>Scoutdesk AI · organization assigned</option>
                <option value="OpenRouter">OpenRouter · use my API key</option>
              </select>
            </label>
            {managedAI && (
              <p className="field-note">Using your organisation’s assigned Scoutdesk AI connection.</p>
            )}
            {providerChoice === "OpenRouter" && (
              <>
            {app.data.cfg.AI === "Off" && (
              <p className="field-note">
                AI is Off because this server has no provider key loaded. Save
                an OpenRouter key here, then test the connection.
              </p>
            )}
            <Field
              label="OpenRouter API key"
              type="password"
              autoComplete="new-password"
              maxLength={206}
              placeholder="Paste your OpenRouter key"
              value={providerKey}
              onChange={(event) => setProviderKey(event.target.value)}
            />
            <Button
              className="dark"
              disabled={connecting || !providerKey.trim()}
              action={async () => {
                setConnecting(true);
                setProviderStatus("Saving the OpenRouter key privately…");
                try {
                  const result = window.scoutDesktop?.ai?.saveProvider
                    ? await window.scoutDesktop.ai.saveProvider({ provider: "OpenRouter", apiKey: providerKey, model: providerModel, visionModel, visualEnabled: visionEnabled })
                    : await api("aiKeySave", { key: providerKey });
                  setProviderKey("");
                  setProviderChoice("OpenRouter");
                  await app.refresh();
                  setProviderStatus(
                    `${result.provider} key saved privately. Test the connection to verify it.`,
                  );
                } catch (error) {
                  setProviderStatus("Key not saved: " + error.message);
                } finally {
                  setConnecting(false);
                }
              }}
            >
              {connecting ? (
                "Saving…"
              ) : (
                <>
                  <Icon name="key" /> Save API key
                </>
              )}
            </Button>
            <Field
              label="OpenRouter model ID"
              maxLength={120}
              placeholder="provider/model-name"
              value={providerModel}
              onChange={(event) => setProviderModel(event.target.value)}
            />
            <Button
              disabled={connecting || !providerModel.trim() || app.data.cfg.AI !== "OpenRouter"}
              action={async () => {
                setConnecting(true);
                setProviderStatus("Saving the OpenRouter model selection…");
                try {
                  const result = window.scoutDesktop?.ai?.saveProvider
                    ? await window.scoutDesktop.ai.saveProvider({ provider: "OpenRouter", model: providerModel, visionModel, visualEnabled: visionEnabled })
                    : await api("aiModelSave", { model: providerModel });
                  await app.refresh();
                  setProviderModel(result.model);
                  setProviderStatus(`Reply model saved: ${result.model}.`);
                } catch (error) {
                  setProviderStatus("Model not saved: " + error.message);
                } finally {
                  setConnecting(false);
                }
              }}
            >
              Save reply model
            </Button>
            <Button
              disabled={connecting || app.data.cfg.AI === "Off"}
              action={async () => {
                setConnecting(true);
                setProviderStatus("Testing the configured AI provider…");
                try {
                  const result = await api("aiConnect", {});
                  setProviderStatus(
                    `${result.provider} connected. Chat API test passed.`,
                  );
                } catch (error) {
                  setProviderStatus("Connection failed: " + error.message);
                } finally {
                  setConnecting(false);
                }
              }}
            >
              {connecting ? (
                "Testing…"
              ) : (
                <>
                  <Icon name="connect" /> Test / connect
                </>
              )}
            </Button>
            <p
              className={
                providerStatus.startsWith("Connection failed")
                  ? "error"
                  : "field-note"
              }
              role={
                providerStatus.startsWith("Connection failed")
                  ? "alert"
                  : "status"
              }
            >
              {providerStatus}
            </p>
            <Button
              action={async () => {
                setAiResult("Testing chat and research AI...");
                try {
                  const result = await api("aiTest", {});
                  setAiResult(
                    `${result.provider} connected: chat and research tests passed.`,
                  );
                } catch (e) {
                  setAiResult("AI test failed: " + e.message);
                }
              }}
            >
              Test AI connection
            </Button>
            {aiResult && (
              <p
                role={
                  aiResult.startsWith("AI test failed") ? "alert" : "status"
                }
              >
                {aiResult}
              </p>
            )}
            {app.data.cfg.AI === "OpenRouter" && (
              <div className="ai-model-note">
                <b>Reply model</b>
                <span>
                  Scoutdesk uses the saved model ID for chat and customer replies.
                  Choose a model enabled for your OpenRouter key.
                </span>
                <span>
                  Screenshot context follows the control below and is sent with
                  verified conversation text when enabled. Screenshots can include
                  names and message text.
                </span>
              </div>
            )}
            {canUseVision && (
              <div className="ai-vision-settings">
                <div className="ai-vision-heading">
                  <div>
                    <b>WhatsApp screenshot context</b>
                    <small>
                      Current: {app.data.cfg.visionAI ? `On${managedAI ? " - organization-assigned model" : ` - ${app.data.cfg.visionModel}`}` : "Off"}
                    </small>
                  </div>
                  <label className="ai-vision-toggle">
                    <input
                      type="checkbox"
                      checked={visionEnabled}
                      onChange={(event) => setVisionEnabled(event.target.checked)}
                    />
                    Send screenshots with AI replies
                  </label>
                </div>
                {!managedAI && <Field
                  label="Vision-capable OpenRouter model ID"
                  maxLength={120}
                  placeholder="provider/vision-model"
                  value={visionModel}
                  onChange={(event) => setVisionModel(event.target.value)}
                />}
                <small>
                  {managedAI
                    ? "When on, the cropped WhatsApp screenshot and verified text history go through your organisation's assigned AI model. If that model does not accept images, Scoutdesk retries using the verified text history."
                    : "When on, Scoutdesk sends a cropped screenshot of the open WhatsApp conversation with its text history, then checks the generated reply against the visible chat. Use a model that accepts images."}
                </small>
                <Button
                  disabled={connecting || (!managedAI && visionEnabled && !visionModel.trim())}
                  action={async () => {
                    setConnecting(true);
                    setVisionStatus("Saving screenshot context settings…");
                    try {
                      const result = providerChoice === "OpenRouter" && window.scoutDesktop?.ai?.saveProvider
                        ? await window.scoutDesktop.ai.saveProvider({ provider: "OpenRouter", model: providerModel, visionModel, visualEnabled: visionEnabled })
                        : await api("aiVisionSave", { enabled: visionEnabled, model: visionModel });
                      await app.refresh();
                      setVisionStatus(result.enabled
                        ? `Screenshot context enabled with ${result.model}.`
                        : "Screenshot context disabled.");
                    } catch (error) {
                      setVisionStatus("Screenshot settings not saved: " + error.message);
                    } finally {
                      setConnecting(false);
                    }
                  }}
                >
                  Save screenshot settings
                </Button>
                {visionStatus && <p role="status">{visionStatus}</p>}
              </div>
            )}
            {app.data.cfg.AI === "OpenRouter" && (
              <p>
                Current reply model: <code>{app.data.cfg.openRouterModel || "openrouter/free"}</code>. Choose a vision-capable model above to have Scoutdesk wait for the chat to settle and compare the screenshot with the verified conversation before sending.
              </p>
            )}
              </>
            )}
          </section>
        </div>
        </div>
      </section>

      <section className="ws-block" id="settings-guardrails">
        <div className="ws-block-head">
          <div>
            <span className="ws-kicker">Guardrails &amp; data</span>
            <h2>Automation, backups &amp; compliance</h2>
          </div>
          <p>
            {app.data.me.owner
              ? "Owner controls for AI rules, background replies, local backups, alerts and legal information."
              : "Background replies, alerts and legal information for this workspace."}
          </p>
        </div>
        <div className="ws-controls-grid">
          {app.data.me.owner && <Rules />}
          <Background app={app} />
          {app.data.me.owner && <Maintenance />}
          <Alerts settings />
          <Legal />
        </div>
      </section>
    </div>
  );
}
