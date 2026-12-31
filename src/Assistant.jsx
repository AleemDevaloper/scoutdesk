import { ask } from "./popup";
import React, { useEffect, useRef, useState } from "react";
import { api } from "./lib";
import { Button } from "./ui";

const maxFileBytes = 4 * 1024 * 1024,
  maxTotalBytes = 8 * 1024 * 1024;
const starters = [
  "Help me explain our offer clearly.",
  "Who is the best-fit customer for this business?",
  "Help me prepare a short, honest sales pitch.",
];

export async function encodeFile(file) {
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return { name: file.name, data: String(dataUrl).split(",")[1] };
}

export async function recordingToWav(blob) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass || !window.OfflineAudioContext)
    throw Error("Voice recording is not supported by this browser.");
  const context = new AudioContextClass();
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    if (!decoded.duration || decoded.duration > 60)
      throw Error("Voice recordings must be 60 seconds or shorter.");
    const sampleRate = 16000,
      length = Math.ceil(decoded.duration * sampleRate),
      offline = new OfflineAudioContext(1, length, sampleRate),
      source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination);
    source.start();
    const audio = await offline.startRendering(),
      samples = audio.getChannelData(0),
      bytes = new ArrayBuffer(44 + samples.length * 2),
      view = new DataView(bytes);
    const write = (offset, value) => {
      for (let i = 0; i < value.length; i++)
        view.setUint8(offset + i, value.charCodeAt(i));
    };
    write(0, "RIFF");
    view.setUint32(4, 36 + samples.length * 2, true);
    write(8, "WAVE");
    write(12, "fmt ");
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    write(36, "data");
    view.setUint32(40, samples.length * 2, true);
    for (let i = 0; i < samples.length; i++) {
      const sample = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(
        44 + i * 2,
        sample < 0 ? sample * 0x8000 : sample * 0x7fff,
        true,
      );
    }
    return new File([bytes], "voice-note.wav", { type: "audio/wav" });
  } finally {
    await context.close();
  }
}

export function Assistant({ app }) {
  const [conversations, setConversations] = useState([]),
    [active, setActive] = useState(""),
    [messages, setMessages] = useState([]),
    [draft, setDraft] = useState(""),
    [attachments, setAttachments] = useState([]),
    [loading, setLoading] = useState(false),
    [sending, setSending] = useState(false),
    [recording, setRecording] = useState(false),
    [error, setError] = useState("");
  const [search, searchFor] = useState(""),
    [listen, setListen] = useState(false),
    [speak, S] = useState(false),
    [lang, L] = useState(navigator.language || "en-US"),
    [copied, C] = useState(null);
  const recognition = useRef(null);
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  function read(text) {
    if (!window.speechSynthesis) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    speechSynthesis.speak(u);
  }
  function dictate() {
    if (recognition.current) {
      recognition.current.stop();
      return;
    }
    if (!Speech)
      return setError("Dictation unavailable. Use Record voice instead.");
    const r = (recognition.current = new Speech());
    r.lang = lang;
    r.continuous = true;
    r.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal)
          setDraft((v) => (v + " " + t).trim().slice(0, 8000));
      }
    };
    r.onerror = (e) => setError("Dictation stopped · " + e.error);
    r.onend = () => {
      setListen(false);
      recognition.current = null;
    };
    try {
      r.start();
      setListen(true);
    } catch (e) {
      recognition.current = null;
      setError(e.message);
    }
  }
  useEffect(
    () => () => {
      recognition.current?.abort();
      window.speechSynthesis?.cancel();
    },
    [active],
  );
  const bottom = useRef(null),
    recorder = useRef(null),
    mediaStream = useRef(null),
    recordingTimer = useRef(null);

  useEffect(() => {
    let live = true;
    api("chatList", {})
      .then(({ conversations: rows }) => {
        if (!live) return;
        setConversations(rows);
        if (rows.length) setActive(rows[0].id);
      })
      .catch((e) => {
        if (live) setError(e.message);
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!active) {
      setMessages([]);
      return;
    }
    let live = true;
    setLoading(true);
    api("chatHistory", { id: active })
      .then(({ messages: rows }) => {
        if (live) setMessages(rows);
      })
      .catch((e) => {
        if (live) setError(e.message);
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [active]);
  useEffect(() => {
    if (!active) return;
    let gone = false,
      timer;
    const poll = async () => {
      try {
        const result = await api("chatBriefing", { id: active });
        if (!gone && result.briefing)
          setMessages((old) => [
            ...old,
            { ...result.briefing, attachments: [] },
          ]);
      } catch {
        // Automatic updates are advisory; they must not block chat history.
      } finally {
        if (!gone) timer = setTimeout(poll, 30000);
      }
    };
    timer = setTimeout(poll, 3000);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [active]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  useEffect(
    () => () => {
      clearTimeout(recordingTimer.current);
      if (recorder.current?.state === "recording") recorder.current.stop();
      mediaStream.current?.getTracks().forEach((track) => track.stop());
    },
    [],
  );

  async function newConversation() {
    setError("");
    const row = await api("chatCreate", {});
    setConversations((old) => [row, ...old]);
    setMessages([]);
    setDraft("");
    setAttachments([]);
    if (row.id !== active) {
      setDraft("");
      setAttachments([]);
    }
    setActive(row.id);
  }

  async function renameConversation(row) {
    const title = await ask("Conversation title", row.title);
    if (title === null) return;
    setError("");
    try {
      const updated = await api("chatRename", { id: row.id, title });
      setConversations((old) =>
        old.map((conversation) =>
          conversation.id === row.id ? updated : conversation,
        ),
      );
    } catch (e) {
      setError(e.message);
    }
  }

  async function trashConversation(row) {
    if (!(await ask(`Move "${row.title}" to Trash?`))) return;
    setError("");
    try {
      await api("chatTrash", { id: row.id });
      const remaining = conversations.filter(
        (conversation) => conversation.id !== row.id,
      );
      setConversations(remaining);
      if (active === row.id) setActive(remaining[0]?.id || "");
    } catch (e) {
      setError(e.message);
    }
  }

  function addFiles(files) {
    const next = [...attachments, ...files];
    if (next.length > 4) {
      setError("Attach up to 4 files per message.");
      return;
    }
    if (next.some((file) => file.size > maxFileBytes)) {
      setError("Each attachment must be 4 MB or smaller.");
      return;
    }
    if (next.reduce((sum, file) => sum + file.size, 0) > maxTotalBytes) {
      setError("Attachments must total 8 MB or less per message.");
      return;
    }
    setError("");
    setAttachments(next);
  }

  async function toggleRecording() {
    if (recorder.current?.state === "recording") {
      recorder.current.stop();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      throw Error("Voice recording is not supported by this browser.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }),
      chunks = [],
      activeRecorder = new MediaRecorder(stream);
    mediaStream.current = stream;
    recorder.current = activeRecorder;
    activeRecorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    activeRecorder.onerror = () => setError("Voice recording failed.");
    activeRecorder.onstop = async () => {
      clearTimeout(recordingTimer.current);
      setRecording(false);
      stream.getTracks().forEach((track) => track.stop());
      mediaStream.current = null;
      try {
        addFiles([await recordingToWav(new Blob(chunks))]);
      } catch (e) {
        setError(e.message);
      }
    };
    activeRecorder.start();
    setRecording(true);
    setError("");
    recordingTimer.current = setTimeout(() => {
      if (activeRecorder.state === "recording") activeRecorder.stop();
    }, 60000);
  }

  async function send(event) {
    event.preventDefault();
    const content = draft.trim();
    if (listen || recording)
      return setError("Stop voice input before sending.");
    if (!active || (!content && !attachments.length) || sending) return;
    setError("");
    setSending(true);
    const pendingId = "pending-" + Date.now();
    setMessages((old) => [
      ...old,
      {
        id: pendingId,
        role: "user",
        content,
        created_at: new Date().toISOString(),
      },
    ]);
    try {
      const files = await Promise.all(attachments.map(encodeFile));
      const result = await api("chatSend", {
        id: active,
        message: content,
        attachments: files,
      });
      setMessages((old) => [
        ...old.filter((message) => message.id !== pendingId),
        result.user,
        result.assistant,
      ]);
      setConversations((old) => [
        result.conversation,
        ...old.filter((row) => row.id !== result.conversation.id),
      ]);
      setDraft("");
      setAttachments([]);
      if (speak) read(result.assistant.content);
    } catch (e) {
      setMessages((old) => old.filter((message) => message.id !== pendingId));
      setError(e.message);
    } finally {
      setSending(false);
    }
  }

  const activeConversation = conversations.find((row) => row.id === active);
  return (
    <>
      <div className="assistant-heading">
        <div>
          <h1>AI business assistant</h1>
          <p>
            Plan outreach and draft messages. Manage automatic replies in
            WhatsApp.
          </p>
        </div>
        <span className="badge">{app.data.cfg.AI}</span>
      </div>
      {app.data.cfg.AI === "Off" && (
        <div className="assistant-notice" role="status">
          <b>Connect an AI provider in Settings to start chatting.</b>
          {app.can("settings") && (
            <Button action={() => app.go(5)}>Open AI setup instructions</Button>
          )}
        </div>
      )}
      {app.data.cfg.AI === "OpenRouter" && (
        <p className="assistant-notice">
          Chat and writing: <code>{app.data.cfg.openRouterModel || "openrouter/free"}</code> · Research choices:{" "}
          <code>perplexity/pplx-decider-v1.3:free</code>
        </p>
      )}
      <div className="assistant-layout">
        <div className="assistant-conversations">
          <div className="assistant-list-heading">
            <h2>Conversations</h2>
            <Button className="dark" action={newConversation}>
              + New chat
            </Button>
          </div>
          <input
            aria-label="Search conversations"
            placeholder="Search conversations"
            value={search}
            onChange={(e) => searchFor(e.target.value)}
          />
          <div className="assistant-list">
            {conversations
              .filter((c) =>
                c.title.toLowerCase().includes(search.toLowerCase()),
              )
              .map((row) => (
                <div className="assistant-conversation-row" key={row.id}>
                  <button
                    type="button"
                    className={
                      "assistant-conversation " +
                      (row.id === active ? "selected" : "")
                    }
                    disabled={sending}
                    onClick={() => {
                      setError("");
                      if (row.id !== active) {
                        setDraft("");
                        setAttachments([]);
                      }
                      setActive(row.id);
                    }}
                  >
                    <b>{row.title}</b>
                    <small>{new Date(row.updated_at).toLocaleString()}</small>
                  </button>
                  <div className="assistant-conversation-actions">
                    <button
                      type="button"
                      aria-label={"Rename " + row.title}
                      disabled={sending}
                      onClick={() => renameConversation(row)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={"Move " + row.title + " to Trash"}
                      disabled={sending}
                      onClick={() => trashConversation(row)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            {!conversations.length && (
              <p className="assistant-empty-list">
                Your saved chats appear here.
              </p>
            )}
          </div>
          <p className="assistant-privacy">
            Chats are saved locally in Scoutdesk's database.
          </p>
        </div>
        <section className="assistant-chat">
          <div className="assistant-chat-title">
            <div>
              <h2>{activeConversation?.title || "New conversation"}</h2>
              <small>Scoutdesk AI · Business strategy and pitch support</small>
            </div>
          </div>
          <div className="assistant-messages" aria-live="polite">
            {loading ? (
              <p className="assistant-intro">Loading conversation…</p>
            ) : messages.length ? (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={"assistant-message " + message.role}
                >
                  <small>
                    {message.role === "user" ? "You" : "Scoutdesk AI"}
                  </small>
                  <div dir="auto">{message.content}</div>
                  {message.content && (
                    <div className="sdTools">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(
                              message.content,
                            );
                            C(message.id);
                          } catch {
                            setError(
                              "Clipboard unavailable. Select the text to copy.",
                            );
                          }
                        }}
                      >
                        {copied === message.id ? "Copied" : "Copy"}
                      </button>
                      {message.role === "assistant" &&
                        window.speechSynthesis && (
                          <button
                            type="button"
                            onClick={() => read(message.content)}
                          >
                            Read aloud
                          </button>
                        )}
                    </div>
                  )}
                  {message.attachments?.length > 0 && (
                    <div className="assistant-message-attachments">
                      {message.attachments.map((file) => {
                        const url = `data:${file.mime};base64,${file.data}`;
                        return file.mime.startsWith("image/") ? (
                          <img key={file.id} src={url} alt={file.name} />
                        ) : file.mime.startsWith("audio/") ? (
                          <audio key={file.id} controls src={url}>
                            Audio preview unavailable.
                          </audio>
                        ) : (
                          <a
                            key={file.id}
                            href={url}
                            download={file.name}
                            className="assistant-attachment-link"
                          >
                            {file.name}
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div className="assistant-intro">
                <img src="/spark.svg" width="48" alt="" />
                <h2>What would you like to work on?</h2>
                <p>
                  Share business details, ask about your offer, or work on a
                  sales pitch. The assistant will ask questions when important
                  details are missing.
                </p>
                <div className="assistant-starters">
                  {starters.map((prompt) => (
                    <button
                      type="button"
                      key={prompt}
                      disabled={!active || sending}
                      onClick={() => setDraft(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
                {!active && (
                  <Button className="dark" action={newConversation}>
                    Start a new conversation
                  </Button>
                )}
              </div>
            )}
            {sending && (
              <p role="status">
                <img className="sdSpin" src="/spark.svg" width="20" alt="" />{" "}
                Preparing reply…
              </p>
            )}
            <div ref={bottom} />
          </div>
          <form
            className="assistant-compose"
            onDrop={(e) => {
              e.preventDefault();
              if (active && !sending && e.dataTransfer.files.length)
                addFiles([...e.dataTransfer.files]);
            }}
            onDragOver={(e) => e.preventDefault()}
            onSubmit={send}
          >
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <textarea
              aria-label="Message the AI assistant"
              placeholder={
                active
                  ? "Ask about your business or sales pitch…"
                  : "Start a new chat first"
              }
              value={draft}
              maxLength={8000}
              disabled={!active || sending}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form.requestSubmit();
                }
              }}
            />
            <div className="sdVoice">
              <button
                type="button"
                disabled={!active || sending || recording}
                aria-pressed={listen}
                onClick={dictate}
              >
                {listen ? "Stop dictation" : "Dictate"}
              </button>
              <select
                aria-label="Speech language"
                disabled={listen}
                value={lang}
                onChange={(e) => L(e.target.value)}
              >
                {[
                  ...new Set([
                    navigator.language,
                    "en-US",
                    "en-GB",
                    "ur-PK",
                    "hi-IN",
                    "ar-SA",
                  ]),
                ].map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
              {window.speechSynthesis && (
                <>
                  <button
                    type="button"
                    aria-pressed={speak}
                    onClick={() => {
                      if (speak) speechSynthesis.cancel();
                      S(!speak);
                    }}
                  >
                    Spoken replies · {speak ? "On" : "Off"}
                  </button>
                  <button
                    type="button"
                    onClick={() => speechSynthesis.cancel()}
                  >
                    Stop audio
                  </button>
                </>
              )}
            </div>
            <div className="assistant-compose-tools">
              <label className="assistant-file-button">
                Attach files
                <input
                  type="file"
                  multiple
                  disabled={!active || sending || recording}
                  accept=".jpg,.jpeg,.png,.webp,.mp3,.wav,.pdf,.docx,.xlsx,.txt,.md,.csv,.zip"
                  onChange={(event) => {
                    addFiles(Array.from(event.target.files || []));
                    event.target.value = "";
                  }}
                />
              </label>
              <Button
                disabled={!active || sending || listen}
                action={toggleRecording}
              >
                {recording ? "Stop recording" : "Record voice"}
              </Button>
              {recording && (
                <small role="status">Recording · stops after 60 seconds</small>
              )}
            </div>
            {attachments.length > 0 && (
              <div className="assistant-file-list">
                {attachments.map((file, index) => (
                  <span className="assistant-file-chip" key={file.name + index}>
                    {file.name}
                    <button
                      type="button"
                      aria-label={"Remove " + file.name}
                      disabled={sending || recording}
                      onClick={() =>
                        setAttachments((old) =>
                          old.filter((_, fileIndex) => fileIndex !== index),
                        )
                      }
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="assistant-compose-footer">
              <small>
                Enter to send · Shift+Enter for a new line · 4 files, 8 MB total
              </small>
              <button
                className="dark"
                type="submit"
                disabled={
                  !active || (!draft.trim() && !attachments.length) || sending
                }
                aria-busy={sending}
              >
                {sending ? "Thinking…" : "Send"}
              </button>
            </div>
          </form>
        </section>
      </div>
      <p className="assistant-disclosure">
        This workspace shares conversations with staff who have assistant
        access. Sales briefings can send CRM and message history to the selected
        AI provider. Dictation may use your browser’s speech service. Your
        messages and configured business details are sent to the selected AI
        provider for replies. Do not enter passwords, API keys, or private
        customer information. AI output can be wrong; review it before use.
      </p>
    </>
  );
}
