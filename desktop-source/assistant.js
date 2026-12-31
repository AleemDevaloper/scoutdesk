import { randomUUID, createHash } from "node:crypto";
import { prepareAttachments } from "./attachments.js";
import { chat as requestChat } from "./services.js";

export function assistant({ db, model = requestChat, context = () => ({}) }) {
  db.exec(`CREATE TABLE IF NOT EXISTS ai_conversations(
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ai_messages(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('user','assistant')),
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY(conversation_id) REFERENCES ai_conversations(id)
  );
  CREATE INDEX IF NOT EXISTS ai_messages_by_conversation
    ON ai_messages(conversation_id,id);
  CREATE TABLE IF NOT EXISTS ai_attachments(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    message_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    data BLOB NOT NULL,
    extracted_text TEXT NOT NULL,
    FOREIGN KEY(message_id) REFERENCES ai_messages(id)
  );
  CREATE INDEX IF NOT EXISTS ai_attachments_by_message
    ON ai_attachments(message_id,id);
  CREATE TABLE IF NOT EXISTS ai_briefings(
    fingerprint TEXT PRIMARY KEY,
    created_at TEXT NOT NULL
  );`);
  if (
    !db
      .prepare("pragma table_info(ai_conversations)")
      .all()
      .some((column) => column.name === "deleted_at")
  )
    db.exec("alter table ai_conversations add column deleted_at text");
  const busy = new Set();
  const conversation = (id) => {
    const row = db
      .prepare(
        "select id,title,created_at,updated_at from ai_conversations where id=? and deleted_at is null",
      )
      .get(String(id || ""));
    if (!row) throw Error("Conversation not found");
    return row;
  };
  const list = () =>
    db
      .prepare(
        "select id,title,created_at,updated_at from ai_conversations where deleted_at is null order by updated_at desc limit 200",
      )
      .all();
  const listTrash = () =>
    db
      .prepare(
        "select id,title,created_at,updated_at,deleted_at from ai_conversations where deleted_at is not null order by deleted_at desc limit 200",
      )
      .all();
  const fileList = (messageId) =>
    db
      .prepare(
        "select id,name,mime,data from ai_attachments where message_id=? order by id",
      )
      .all(messageId)
      .map((file) => ({
        id: file.id,
        name: file.name,
        mime: file.mime,
        data: Buffer.from(file.data).toString("base64"),
      }));

  async function action(name, input = {}, salesAccess = true) {
    if (name === "chatList") return { conversations: list() };
    if (name === "chatTrashList") return { conversations: listTrash() };
    if (name === "chatCreate") {
      const id = randomUUID(),
        now = new Date().toISOString();
      db.prepare(
        "insert into ai_conversations(id,title,created_at,updated_at) values(?,?,?,?)",
      ).run(id, "New conversation", now, now);
      return {
        id,
        title: "New conversation",
        created_at: now,
        updated_at: now,
      };
    }
    if (name === "chatRename") {
      const current = conversation(input.id),
        title = String(input.title || "")
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 100);
      if (busy.has(current.id)) throw Error("This conversation is responding.");
      if (!title) throw Error("Enter a conversation title.");
      const updated_at = new Date().toISOString();
      db.prepare(
        "update ai_conversations set title=?,updated_at=? where id=? and deleted_at is null",
      ).run(title, updated_at, current.id);
      return { ...current, title, updated_at };
    }
    if (name === "chatTrash") {
      const current = conversation(input.id);
      if (busy.has(current.id)) throw Error("This conversation is responding.");
      db.prepare(
        "update ai_conversations set deleted_at=? where id=? and deleted_at is null",
      ).run(new Date().toISOString(), current.id);
      return {};
    }
    if (name === "chatRestore") {
      const current = db
        .prepare(
          "select id,title,created_at,updated_at from ai_conversations where id=? and deleted_at is not null",
        )
        .get(String(input.id || ""));
      if (!current) throw Error("Trashed conversation not found");
      db.prepare("update ai_conversations set deleted_at=null where id=?").run(
        current.id,
      );
      return current;
    }
    if (name === "chatPurge") {
      const current = db
        .prepare(
          "select id from ai_conversations where id=? and deleted_at is not null",
        )
        .get(String(input.id || ""));
      if (!current) throw Error("Trashed conversation not found");
      if (busy.has(current.id)) throw Error("This conversation is responding.");
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          "delete from ai_attachments where message_id in (select id from ai_messages where conversation_id=?)",
        ).run(current.id);
        db.prepare("delete from ai_messages where conversation_id=?").run(
          current.id,
        );
        db.prepare("delete from ai_conversations where id=?").run(current.id);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return {};
    }
    if (name === "chatHistory") {
      const current = conversation(input.id);
      const messages = db
        .prepare(
          "select id,role,content,created_at from ai_messages where conversation_id=? order by id",
        )
        .all(current.id);
      return {
        conversation: current,
        messages: messages.map((message) => ({
          ...message,
          attachments: fileList(message.id),
        })),
      };
    }
    if (name === "chatBriefing") {
      if (!salesAccess) return { briefing: null };
      const current = conversation(input.id);
      const snapshot = context(salesAccess);
      const o = snapshot.operations;
      if (!o) return { briefing: null };
      const fingerprint = createHash("sha256")
        .update(
          JSON.stringify([
            o.received,
            o.replies,
            o.total,
            o.held,
            o.listening,
            o.campaignActive,
            o.warning,
            o.daily,
            snapshot.recentActivity?.[0]?.at,
            snapshot.recentWhatsApp?.[0]?.at,
          ]),
        )
        .digest("hex");
      if (
        !db
          .prepare("insert or ignore into ai_briefings values(?,?)")
          .run(fingerprint, new Date().toISOString()).changes
      )
        return { briefing: null };
      const answer = [
        o.listening
          ? "Inbox listening"
          : o.armed
            ? "Inbox reconnecting"
            : "Inbox inactive",
        o.campaignActive ? "Campaign running" : "No opening queue",
        o.received + " customer messages today",
        o.replies + " AI replies today",
        o.held + " on hold",
        o.total + " leads",
        o.warning,
      ]
        .filter(Boolean)
        .join(" · ");
      const now = new Date().toISOString();
      db.prepare(
        "insert into ai_messages(conversation_id,role,content,created_at) values(?,?,?,?)",
      ).run(current.id, "assistant", "Automatic update · " + answer, now);
      db.prepare("update ai_conversations set updated_at=? where id=?").run(
        now,
        current.id,
      );
      return {
        briefing: {
          role: "assistant",
          content: "Automatic update · " + answer,
          created_at: now,
        },
      };
    }
    if (name !== "chatSend") throw Error("Unknown assistant action");

    const current = conversation(input.id),
      typed = String(input.message || "").trim();
    if (typed.length > 8000)
      throw Error("Enter a message up to 8,000 characters.");
    if (
      !typed &&
      (!Array.isArray(input.attachments) || !input.attachments.length)
    )
      throw Error("Write a message or attach a file.");
    if (busy.has(current.id)) throw Error("This conversation is responding.");

    busy.add(current.id);
    try {
      const prepared = await prepareAttachments(input.attachments),
        content = typed || "Please analyze the attached file(s).";
      if (prepared.text.length > 20000)
        throw Error("Extracted document text exceeds 20,000 characters.");
      const recent = db
        .prepare(
          "select id,role,content from ai_messages where conversation_id=? order by id desc limit 12",
        )
        .all(current.id)
        .reverse();
      const lastMediaId = [...recent]
        .reverse()
        .find(
          (message) =>
            message.role === "user" &&
            db
              .prepare(
                "select id from ai_attachments where message_id=? and (mime like 'image/%' or mime like 'audio/%') limit 1",
              )
              .get(message.id),
        )?.id;
      const history = recent.map((message) => {
        const extracted = db
          .prepare(
            "select extracted_text from ai_attachments where message_id=? and extracted_text!=''",
          )
          .all(message.id)
          .map((file) => file.extracted_text)
          .join("\n");
        return {
          role: message.role,
          content: (message.content + "\n" + extracted).slice(-2000),
          attachments:
            message.id === lastMediaId
              ? fileList(message.id).filter(
                  (file) =>
                    file.mime.startsWith("image/") ||
                    file.mime.startsWith("audio/"),
                )
              : [],
        };
      });
      const modelContent =
        content + (prepared.text ? "\n\n" + prepared.text : "");
      const answer = String(
        await model(
          [
            ...history,
            {
              role: "user",
              content: modelContent,
              attachments: prepared.media,
            },
          ],
          context(salesAccess, content),
          prepared.media,
        ),
      ).trim();
      if (!answer || answer.length > 8000)
        throw Error("The AI returned an empty or oversized reply.");

      const now = new Date().toISOString(),
        savedContent =
          content +
          (prepared.files.length
            ? "\n[Attachments: " +
              prepared.files.map((file) => file.name).join(", ") +
              "]"
            : ""),
        title =
          current.title === "New conversation"
            ? content.replace(/\s+/g, " ").slice(0, 57) +
              (content.length > 57 ? "..." : "")
            : current.title;
      db.exec("BEGIN IMMEDIATE");
      try {
        const saveMessage = db.prepare(
          "insert into ai_messages(conversation_id,role,content,created_at) values(?,?,?,?)",
        );
        const userId = Number(
          saveMessage.run(current.id, "user", content, now).lastInsertRowid,
        );
        const assistantId = Number(
          saveMessage.run(current.id, "assistant", answer, now).lastInsertRowid,
        );
        const saveFile = db.prepare(
          "insert into ai_attachments(message_id,name,mime,data,extracted_text) values(?,?,?,?,?)",
        );
        for (const file of prepared.files)
          saveFile.run(
            userId,
            file.name,
            file.mime,
            file.data,
            file.extractedText,
          );
        db.prepare(
          "update ai_conversations set title=?,updated_at=? where id=?",
        ).run(title, now, current.id);
        db.exec("COMMIT");
        return {
          conversation: { ...current, title, updated_at: now },
          user: {
            id: userId,
            role: "user",
            content: savedContent,
            created_at: now,
            attachments: fileList(userId),
          },
          assistant: {
            id: assistantId,
            role: "assistant",
            content: answer,
            created_at: now,
            attachments: [],
          },
        };
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    } finally {
      busy.delete(current.id);
    }
  }
  return { action };
}
