import {Quality} from "./Upgrade"
import { filters } from "./Monitor";
import { ask } from "./popup";
import { Face, Glyph } from "./Home";
import React, { useState, useEffect } from "react";
import { api, stages, pages, csv, leadStageLabel } from "./lib";
import { Button, Field, Icon, Modal } from "./ui";
import { WebPanel } from "./WhatsApp";

const eligibleForWhatsApp = (lead, intro) =>
  lead.waOK &&
  !lead.signal?.held &&
  !lead.sample &&
  !["Blocked", "Converted", "Lost", "Booked"].includes(lead.stage) &&
  /^[1-9]\d{6,14}$/.test(lead.phone) &&
  (!intro ||
    ((!!lead.waOptInEvidence || lead.whatsappStatus?.status==="Available" || !window.scoutDesktop) && !lead.webAttempted &&
      !lead.unavailable && lead.whatsappStatus?.status !== "Not on WhatsApp" &&
      !lead.responded)) &&
  (!intro || ["New", "Drafted"].includes(lead.stage));

export function Contacts({ app, overview = false }) {
  const { data, page, show, go } = app;
  const [query, filter] = useState(""),
    [stage, setStage] = useState(page===2 && ["Campaign","AI inbox","Reports","Activity","Recipients"].includes(app.focus)?"":app.focus || ""),
    [ids, select] = useState([]),
    [deleteIds, selectDeleteIds] = useState([]),
    [consentIds, selectConsent] = useState([]),
    [consentSource, setConsentSource] = useState(""),
    [consentAttested, setConsentAttested] = useState(false);
  const wa = page === 2;const [pane,Pane]=useState(["Campaign","AI inbox","Reports","Activity","Recipients"].includes(app.focus)?app.focus:"Campaign");
  const rows = overview
    ? data.leads.slice(0, 5)
    : data.leads.filter(
        (l) =>
          (!stage ||
            (stage.startsWith("wa:")
              ? !l.sample && !!l[stage.slice(3)]
              : stage === "hot"
                ? l.signal?.score >= 81 &&
                  !["Blocked", "Lost", "Converted"].includes(l.stage)
                : stage.split("|").includes(l.stage))) &&
          [l.name, l.email, l.city, l.phone,...(l.tags||[])]
            .join(" ")
            .toLowerCase()
            .includes(query.trim().toLowerCase()),
      );
  const [offset, offsetTo] = useState(0),
    [pageSize, setPageSize] = useState(() => {
      const saved = localStorage.getItem("scoutLeadPageSize");
      return ["30", "50", "100", "200", "all"].includes(saved)
        ? saved
        : "30";
    }),
    size = pageSize === "all" ? Math.max(rows.length, 1) : Number(pageSize),
    start = pageSize === "all"
      ? 0
      : Math.min(offset, Math.max(0, Math.floor((rows.length - 1) / size) * size));
  const consentCandidates =
      !overview && page === 1 && !stage.startsWith("wa:")
        ? rows.filter(
            (lead) =>
              lead.phone &&
              !lead.waOK &&
              !lead.sample &&
              lead.stage !== "Blocked",
          )
        : [],
    consentCandidateIds = new Set(consentCandidates.map((lead) => lead.id)),
    selectedConsent = consentCandidates.filter((lead) =>
      consentIds.includes(lead.id),
    );
  const selected = rows
    .filter((l) => eligibleForWhatsApp(l, false) && ids.includes(l.id))
    .map((l) => l.id);
  const eligibleCounts = {
    missingConsent:rows.filter(l=>!l.waOK&&!l.sample&&!l.noPhone&&["New","Drafted"].includes(l.stage)).length,
    needCheck:0,
    filtered:data.leads.length-rows.length,
    unavailable:rows.filter(l=>l.unavailable).length,
    prior:rows.filter(l=>l.webAttempted||l.responded).length,
    opening: rows.filter((lead) => eligibleForWhatsApp(lead, true)).length,
    watch: rows.filter((lead) => eligibleForWhatsApp(lead, false)).length,
  };
  const selectEligible = (intro = true, count = 30) => {
    const chosen = rows
      .filter((lead) => eligibleForWhatsApp(lead, intro))
      .slice(0, Math.min(30, Math.max(0, Number(count) || 0)))
      .map((lead) => lead.id);
    select(chosen);
    return chosen;
  };
  return (
    <>
      {!overview&&page===1&&<Quality app={app} rows={rows}/>}
      {wa && (
        <WebPanel pane={pane} Pane={Pane}
          app={app}
          ids={selected}
          clear={() => select([])}
          selectEligible={selectEligible}
          eligibleCounts={eligibleCounts}
        />
      )}
      <section hidden={wa&&pane!=="Recipients"} className="card leadbox">
        <div className="flex">
          {overview ? (
            <>
              <h2>Latest leads</h2>
              <button onClick={() => go(1)}>View all →</button>
            </>
          ) : (
            <>
              <h2>
                {pages[page]} · {rows.length}
              </h2>
              <button onClick={() => csv(rows)}>
                <Glyph n={19} />
                Export CSV
              </button>
            </>
          )}
        </div>
        {!overview && (
          <div className="pair pad">
            <input
              aria-label="Search leads"
              placeholder="Company, email, city, phone or tag"
              value={query}
              onChange={(e) => {
                filter(e.target.value);
                offsetTo(0);
                selectDeleteIds([]);
                select([]);
                selectDeleteIds([]);
                selectConsent([]);
              }}
            />
            <select
              aria-label="Filter by stage"
              value={stage}
              onChange={(e) => {
                setStage(e.target.value);
                offsetTo(0);
                selectDeleteIds([]);
                select([]);
                selectDeleteIds([]);
                selectConsent([]);
              }}
            >
              <option value="">All stages</option>
              {Object.entries(filters).map(([k, v]) => (
                <option key={k} value={"wa:" + k}>
                  {v}
                </option>
              ))}
              <option value="New|Drafted">New and drafted</option>
              <option value="Replied|Qualified|Demo Requested">
                In conversation
              </option>
              <option value="Lost|Blocked">Closed</option>
              <option value="hot">Hot leads · 81+</option>
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
        )}
        {!overview && page === 1 && (
          <section className="bulk-lead-actions card pad">
            <div className="flex">
              <div>
                <small>{deleteIds.length} selected</small>
              </div>
              <div className="flex">
                <button
                  type="button"
                  onClick={() =>
                    selectDeleteIds(rows.map((lead) => lead.id))
                  }
                  disabled={!rows.length}
                >
                  <Icon name="select" /> Select all
                </button>
                <button
                  type="button"
                  onClick={() => selectDeleteIds([])}
                  disabled={!deleteIds.length}
                >
                  <Icon name="clear" /> Clear
                </button>
                <Button
                  className="sdDanger"
                  disabled={!deleteIds.length}
                  action={async () => {
                    if (
                      !(await ask(
                        `Move ${deleteIds.length} selected lead${deleteIds.length === 1 ? "" : "s"} to Trash?`,
                      ))
                    )
                      return;
                    const result = await api("leadTrashBulk", {
                      ids: deleteIds,
                    });
                    selectDeleteIds([]);
                    await app.finish(
                      `${result.deleted} lead${result.deleted === 1 ? "" : "s"} moved to Trash.`,
                    );
                  }}
                >
                  <Icon name="delete" /> Delete all
                </Button>
              </div>
            </div>
          </section>
        )}
        {consentCandidates.length > 0 && (
          <section className="bulk-opt-in card pad">
            <div className="flex">
              <div>
                <h3>Confirm WhatsApp opt-in</h3>
                <small>
                  {consentCandidates.length} unconfirmed contacts with phone
                  numbers in this filtered list
                </small>
              </div>
              <div className="flex">
                <button
                  onClick={() =>
                    selectConsent(consentCandidates.map((lead) => lead.id))
                  }
                >
                  <Icon name="select" /> Select all with phone
                </button>
                <button
                  onClick={() => selectConsent([])}
                  disabled={!consentIds.length}
                >
                  <Icon name="clear" /> Clear
                </button>
              </div>
            </div>
            <p>
              Only confirm contacts with explicit WhatsApp consent. The evidence
              reference is saved locally on each selected lead.
            </p>
            <Field
              label="Consent evidence reference"
              maxLength={300}
              placeholder="Private form, consent register, or message reference"
              value={consentSource}
              onChange={(event) => setConsentSource(event.target.value)}
            />
            <label className="bulk-opt-in-attest">
              <input
                type="checkbox"
                checked={consentAttested}
                onChange={(event) => setConsentAttested(event.target.checked)}
              />
              I verified that every selected contact explicitly agreed to
              receive WhatsApp messages.
            </label>
            <Button
              className="dark"
              disabled={
                !selectedConsent.length ||
                !consentSource.trim() ||
                !consentAttested
              }
              action={async () => {
                const result = await api("leadOptInConfirm", {
                  ids: selectedConsent.map((lead) => lead.id),
                  evidenceSource: consentSource,
                  confirm: consentAttested,
                });
                selectConsent([]);
                setConsentSource("");
                setConsentAttested(false);
                await app.finish(
                  `WhatsApp opt-in confirmed for ${result.confirmed} leads with evidence recorded.`,
                );
              }}
            >
              <Icon name="check" /> Confirm opt-in · {selectedConsent.length}
            </Button>
          </section>
        )}
        <div id="list">
          {wa && (rows[0] || data.leads[0]) && (
            <button
              type="button"
              aria-label="WhatsApp"
              title="WhatsApp"
              className="sdIcon"
              onClick={() => show("wa", rows[0] || data.leads[0])}
            >
              <Glyph n={3} />
              <span>WhatsApp</span>
            </button>
          )}
          {rows.slice(start, start + size).map((l) => (
            <div className="line" key={l.id}>
              {!overview && !wa && (
                <input
                  type="checkbox"
                  aria-label={"Select " + l.name + " for deletion"}
                  checked={deleteIds.includes(l.id)}
                  onChange={(event) =>
                    selectDeleteIds(
                      event.target.checked
                        ? [...deleteIds, l.id]
                        : deleteIds.filter((id) => id !== l.id),
                    )
                  }
                />
              )}
              {consentCandidateIds.has(l.id) && (
                <input
                  type="checkbox"
                  aria-label={"Select opt-in confirmation for " + l.name}
                  checked={consentIds.includes(l.id)}
                  onChange={(event) =>
                    selectConsent(
                      event.target.checked
                        ? [...consentIds, l.id]
                        : consentIds.filter((id) => id !== l.id),
                    )
                  }
                />
              )}
              {wa && eligibleForWhatsApp(l, false) && (
                <input
                  type="checkbox"
                  className="recipient"
                  aria-label={"Select " + l.name}
                  checked={ids.includes(l.id)}
                  onChange={(e) =>
                    select(
                      e.target.checked
                        ? [...ids, l.id]
                        : ids.filter((i) => i !== l.id),
                    )
                  }
                />
              )}
              <Face name={l.name} />
              <div className="leadName">
                <b>{l.name}</b>{l.tags?.map(t=><span className="vtag" key={t}>{t}</span>)}{" "}
                <small>
                  {l.signal?.held ? "On hold · " : ""}
                  {l.webAttempted ? "Opening attempted · do not resend · " : ""}
                  {l.signal?.score || 0}/100
                </small>
                {l.sample ? " · Practice" : ""}
                <br />
                <small>
                  {[l.city, l.email, l.phone].filter(Boolean).join(" · ")}
                </small>
              </div>
              <span
                className="badge"
                data-stage={l.stage}
                title={
                  l.stage === "Contacted"
                    ? "Outbound send accepted or message visible; customer delivery is not verified."
                    : l.stage === "Replied"
                      ? "The contact has replied in a recorded conversation."
                      : undefined
                }
              >
                {leadStageLabel(l.stage)}
              </span>
              {l.whatsappStatus && !stage.startsWith("wa:") && (
                <span
                  className={
                    "badge whatsapp-status " +
                    (l.whatsappStatus.status === "Not on WhatsApp"
                      ? "not-on-whatsapp"
                      : "")
                  }
                  title={
                    l.whatsappStatus.reason ||
                    "WhatsApp status recorded for this lead"
                  }
                >
                  WhatsApp · {l.whatsappStatus.status==="Not on WhatsApp"?"Not available":l.whatsappStatus.status}
                </span>
              )}
              {stage.startsWith("wa:") && (
                <small>
                  {l.waOutcome}{" "}
                  {l.signal?.excerpt ? "· " + l.signal.excerpt : ""}
                </small>
              )}
              <span className="leadTools">
                {(wa || stage.startsWith("wa:")) && l.phone && (
                  <Button
                    className="sdIcon"
                    title="Conversation history"
                    aria-label={"Conversation history " + l.name}
                    action={async () =>
                      show("history", l, await api("webHistory", { id: l.id }))
                    }
                  >
                    <Glyph n={5} />
                    <span>Web · Inbox</span>
                  </Button>
                )}
                <button
                  className="sdIcon"
                  title="Edit"
                  aria-label={"Edit " + l.name}
                  onClick={() => show("lead", l)}
                >
                  <Glyph n={18} />
                  <span>Edit</span>
                </button>
                {!overview && (
                  <Button
                    className="sdIcon"
                    title="Delete"
                    aria-label={"Delete " + l.name}
                    action={async () => {
                      if (!(await ask(`Move ${l.name} to Trash?`))) return;
                      await api("leadTrash", { id: l.id });
                      await app.refresh();
                    }}
                  >
                    <Glyph n={12} />
                    <span>Delete</span>
                  </Button>
                )}
                {!overview && l.stage !== "Blocked" && (
                  <>
                    {page !== 3 && page !== 2 && (
                      <button
                        className="sdIcon"
                        title="WhatsApp"
                        aria-label="WhatsApp"
                        onClick={() => show("wa", l)}
                      >
                        <Glyph n={3} />
                        <span>WhatsApp</span>
                      </button>
                    )}
                    {!wa && (
                      <button
                        className="sdIcon"
                        title="Email"
                        aria-label={"Email " + l.name}
                        onClick={() => show("email", l)}
                      >
                        <Glyph n={4} />
                        <span>Email</span>
                      </button>
                    )}
                  </>
                )}
              </span>
            </div>
          ))}
          {!overview && (
            <div className="pager">
              <span>
                {rows.length
                  ? `${start + 1}–${Math.min(rows.length, start + size)} of ${rows.length}`
                  : "0 leads"}
              </span>
              <label>
                Rows
                <select
                  aria-label="Rows per page"
                  value={pageSize}
                  onChange={(event) => {
                    const value = event.target.value;
                    setPageSize(value);
                    localStorage.setItem("scoutLeadPageSize", value);
                    offsetTo(0);
                    selectDeleteIds([]);
                  }}
                >
                  <option value="30">30</option>
                  <option value="50">50</option>
                  <option value="100">100</option>
                  <option value="200">200</option>
                  <option value="all">All</option>
                </select>
              </label>
              <button
                disabled={pageSize === "all" || !start}
                onClick={() => offsetTo(Math.max(0, start - size))}
              >
                Previous
              </button>
              <button
                disabled={pageSize === "all" || start + size >= rows.length}
                onClick={() => offsetTo(start + size)}
              >
                Next
              </button>
            </div>
          )}
          {!rows.length && (
            <div className="empty">
              <h2>
                {data.leads.length ? "No matches" : "Your lead list is empty"}
              </h2>
              <p>
                {data.leads.length
                  ? "Try another search."
                  : "Add your first lead to begin."}
              </p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
export function EditLead({ app, lead }) {
  const [l, set] = useState({ ...lead });
  const field = (k) => ({
    value: l[k] || "",
    onChange: (e) =>
      set({
        ...l,
        [k]: e.target.value,
        ...(k === "phone"
          ? { waOK: false, waOptInEvidence: undefined }
          : k === "email"
            ? { emailOK: false }
            : {}),
      }),
  });
  const permission = (k, label) => (
    <label>
      <input
        type="checkbox"
        disabled={l.sample || l.stage === "Blocked"}
        checked={!!l[k]}
        onChange={(e) => set({ ...l, [k]: e.target.checked })}
      />
      {label}
    </label>
  );
  return (
    <Modal title={l.id ? "Lead details" : "Add lead"} close={app.close}>
      <div className="pair">
        <Field label="Company or name" {...field("name")} />
        <Field label="City" {...field("city")} />
      </div>
      <Field type="email" label="Email" {...field("email")} />
      <Field label="Phone with country code" {...field("phone")} />
      <Field label="Source URL" {...field("source")} />
      <label>
        Stage · Blocking is permanent
        <select {...field("stage")} disabled={lead.stage === "Blocked"}>
          {stages.map((s) => (
            <option key={s} value={s}>
              {leadStageLabel(s)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Notes and permission evidence (required before enabling WhatsApp)
        <textarea {...field("notes")} />
      </label>
      {l.waOptInEvidence && (
        <small>
          WhatsApp opt-in evidence: {l.waOptInEvidence.source} · confirmed by{" "}
          {l.waOptInEvidence.confirmedBy} on{" "}
          {new Date(l.waOptInEvidence.confirmedAt).toLocaleString()}
        </small>
      )}
      {permission("emailOK", "Email outreach authorised")}
      <br />
      {permission("waOK", "WhatsApp opt-in confirmed")}
      <br />
      <Button
        className="dark"
        action={async () => {
          if (
            l.stage === "Blocked" &&
            lead.stage !== "Blocked" &&
            !(await ask("Permanently block outreach?"))
          )
            return;
          await api("lead", l);
          await app.finish("Lead saved");
        }}
      >
        Save lead
      </Button>
    </Modal>
  );
}
export function Compose({ app, lead: l, channel }) {
  const cfg = app.data.cfg,
    mail = channel === "email",
    draft = l[channel + "Draft"];
  const [body, edit] = useState(
    draft?.body ??
      "Hello,\n\nWe are " +
        (cfg.businessName || "Zylvoo") +
        ". We help growing organizations improve business operations with " +
        cfg.offer +
        ". Would a short discussion about your team's workflow be useful?\n\nReply STOP to opt out.",
  );
  const [subject, title] = useState(
      draft?.subject ?? "Business software and automation for growing teams",
    ),
    [offer, setOffer] = useState(cfg.offer);
  const [review, setReview] = useState(null),
    [note, notice] = useState("");
  const [documents, setDocuments] = useState([]),
    [documentId, setDocumentId] = useState("");
  useEffect(() => {
    if (!mail)
      api("trainingDocuments", {})
        .then((r) =>
          setDocuments(
            (r.documents || []).filter(
              (file) =>
                file.approved &&
                [
                  "application/pdf",
                  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                ].includes(file.mime),
            ),
          ),
        )
        .catch(() => setDocuments([]));
  }, [mail]);
  const x = { id: l.id, body, subject, channel };
  const ok =
    app.can("outreach") &&
    !l.signal?.held &&
    !l.sample &&
    (mail ? l.emailOK : l.waOK);
  const url = mail
    ? "mailto:" +
      encodeURIComponent(l.email) +
      "?subject=" +
      encodeURIComponent(subject) +
      "&body=" +
      encodeURIComponent(body)
    : "";
  const missing = app.data.replySetup || [];
  const existing = !!l.webAttempted || !["New", "Drafted"].includes(l.stage);
  const [monitor, setMonitor] = useState(!missing.length);
  async function reviewWebSend() {
    const status = await api("webStatus", {});
    if (!status.ready) {
      if (window.scoutDesktop) {
        app.close();
        app.go(13);
      }
      await api("webOpen", {});
      notice(
        "WhatsApp Web opened. Finish QR login, then select Review WhatsApp send again. Nothing is sent until you approve.",
      );
      return;
    }
    const preview = await api("webPreview", {
      ids: [l.id],
      intro: !existing,
      auto: existing || monitor,
      text: body,
    });
    app.show("review", {}, preview);
  }
  return (
    <Modal
      title={
        review ? "Confirm one send" : mail ? "Sales email" : "WhatsApp draft"
      }
      close={app.close}
    >
      {review ? (
        <>
          <b>To {review.recipient}</b>
          <pre>{review.content}</pre>
          <div className="flex">
            <button onClick={() => setReview(null)}>Edit</button>
            <Button
              className="dark"
              action={async () => {
                await api("send", { ...x, token: review.token });
                await app.finish("Accepted by provider");
              }}
            >
              Send now
            </Button>
          </div>
        </>
      ) : (
        <>
          <p>
            {l.name} · {(mail ? l.email : l.phone) || "Contact missing"}
          </p>
          <Field
            label="Offer for AI drafting"
            value={offer}
            onChange={(e) => setOffer(e.target.value)}
          />
          {mail && (
            <Field
              label="Subject"
              value={subject}
              maxLength={200}
              onChange={(e) => title(e.target.value)}
            />
          )}
          <label>
            Message
            <textarea
              rows="8"
              id="body"
              maxLength={6000}
              value={body}
              onChange={(e) => edit(e.target.value)}
            />
          </label>
          {!mail && documents.length > 0 && (
            <label>
              Approved PDF or DOCX to send
              <select
                value={documentId}
                onChange={(event) => setDocumentId(event.target.value)}
              >
                <option value="">No document</option>
                {documents.map((file) => (
                  <option key={file.id} value={file.id}>
                    {file.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="flex">
            <Button
              action={async () => {
                const r = await api("compose", {
                  ...x,
                  offer,
                  sender: cfg.sender,
                });
                edit(r.body);
                if (mail) title(r.subject);
                notice("Review before saving");
              }}
            >
              AI rewrite
            </Button>
            <Button
              className="dark"
              action={async () => {
                await api("draft", x);
                await app.finish("Draft saved");
              }}
            >
              Save draft
            </Button>
            {draft && (
              <Button
                action={async () => {
                  if (!(await ask("Delete this saved draft?"))) return;
                  await api("draftDelete", { id: l.id, channel });
                  await app.finish("Saved draft deleted");
                }}
              >
                Delete saved draft
              </Button>
            )}
            <Button
              action={async () => {
                await navigator.clipboard.writeText(body);
                notice("Copied");
              }}
            >
              Copy
            </Button>
          </div>
          {ok ? (
            <div className="flex pad">
              {mail ? (
                <a href={url}>Open email app ↗</a>
              ) : (
                <>
                  {missing.length > 0 ? (
                    <small>
                      AI replies unavailable. Complete Settings for{" "}
                      {missing.join(", ")}.
                    </small>
                  ) : existing ? (
                    <small>
                      Monitor new replies only. The draft above will not be
                      sent.
                    </small>
                  ) : (
                    <label>
                      <input
                        type="checkbox"
                        checked={monitor}
                        onChange={(e) => setMonitor(e.target.checked)}
                      />{" "}
                      Keep AI listening and replying after sending
                    </label>
                  )}
                  <Button
                    className="dark"
                    disabled={existing && !!missing.length}
                    action={reviewWebSend}
                  >
                    {existing ? "Review monitoring" : "Review WhatsApp send"}
                  </Button>
                  {documentId && (
                    <Button
                      action={async () => {
                        if (
                          !(await ask(
                            "Send this approved document to " +
                              l.name +
                              " after opening it in WhatsApp?",
                          ))
                        )
                          return;

                        await api("webSendDocument", {
                          id: l.id,
                          documentId: Number(documentId),
                        });
                        await app.finish(
                          "Approved document visible in WhatsApp",
                        );
                      }}
                    >
                      Send approved document
                    </Button>
                  )}
                </>
              )}
              {mail && cfg.Email === "SMTP" && (
                <Button action={async () => setReview(await api("preview", x))}>
                  Review SMTP send
                </Button>
              )}
            </div>
          ) : (
            <p className="pad">
              Sending requires a real contact with channel permission.
            </p>
          )}
          {note && <p role="status">{note}</p>}
        </>
      )}
    </Modal>
  );
}
