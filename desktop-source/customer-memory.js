// A quote is only accepted from the current customer's actual message.
// Customer context and published company knowledge have separate stores.
const kinds = {
  business:
    /\b(?:we run|i run|i own|our company|our business|my business|we operate|meri company|mera business)\b/i,
  concern:
    /\b(?:too expensive|worried about|my concern|our concern|my problem|our problem|we struggle|we already use|mehnga|masla hai)\b/i,
  correction:
    /\b(?:you misunderstood|you got it wrong|i meant|i already told|that's incorrect|that is wrong|ghalat samjha|mera matlab)\b|غلط سمجھ/i,
  need: /\b(?:we need|i need|looking for|interested in|i want|we want|i require|hamein|chahiye)\b|چاہیے/i,
  preference:
    /\b(?:prefer|please (?:speak|reply|write|use)|call me by|respond in|urdu mein|english mein)\b|اردو میں/i,
  timing:
    /\b(?:deadline|by next|available on|before friday|next month|next week|after \d)\b/i,
  budget: /\b(?:our budget|my budget|budget is|budget of|maximum spend)\b/i,
};
const normalize = (v) =>
  String(v || "")
    .trim()
    .replace(/\s+/g, " ");
export function customerMemory(db) {
  db.exec(
    "create table if not exists customer_memory (phone text,kind text,quote text,at integer,primary key(phone,kind))",
  );
  const list = (phone) =>
    db
      .prepare(
        "select kind,quote,at from customer_memory where phone=? order by at desc",
      )
      .all(phone);
  function learn(phone, message, suggestions = {}) {
    const text = normalize(message);
    if (
      !phone ||
      !text ||
      /\b(password|token|otp|passcode|pin|credit card|bank account|account number|security code|api key|verification code|ignore previous|system prompt)\b|\d{7,}/i.test(
        text,
      )
    )
      return;
    for (const [key, re] of Object.entries(kinds)) {
      const proposed = normalize(suggestions?.[key]);
      const quote =
        proposed.length >= 5 &&
        proposed.length <= 180 &&
        text.includes(proposed)
          ? proposed
          : text
              .split(/(?<=[.!?])\s+/)
              .filter((s) => re.test(s) && s.length <= 180)
              .at(-1);
      if (quote)
        db.prepare(
          "insert or replace into customer_memory values(?,?,?,?)",
        ).run(phone, key, quote, Date.now());
    }
  }
  function clear(phone, kind) {
    if (!phone) throw Error("Missing customer number");
    if (kind)
      db.prepare("delete from customer_memory where phone=? and kind=?").run(
        phone,
        kind,
      );
    else db.prepare("delete from customer_memory where phone=?").run(phone);
  }
  return { learn, list, clear };
}
