// Structured, deterministic conversation understanding.
// This module is provider-independent: it preserves message order, detects
// duplicates, groups unanswered turns and classifies language/intent/sentiment.
// It is advisory context for the model; it never authorizes a send.

const clean = (s) =>
  String(s ?? "")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const URDU_SCRIPT = /[\u0600-\u06FF]/;
const ROMAN_URDU_WORDS =
  /\b(kya|kia|kaise|kese|kitne|kitna|kitni|kab|kahan|kahaan|hai|hain|ho|hun|aap|ap|mein|main|nahi|nai|shukriya|thanks|chahiye|chahye|milega|milta|batao|bataen|karna|karni|karne|ga|gi|ge|ke|ki|ka|se|par|abhi|aaj|kal|paisa|paise|qeemat|qemat|rate|booking|book|band|khula|khulte|kholte|open|close|demo|call|meeting|masla|problem|complaint|shikayat|insan|numainda|agent|manager|order|khareedna|khareed|lena|dena|kab tak|kitne ka|kaise kaam|samajh|theek|acha|achha|haan|han|ji|salam|assalam|alaikum|walaikum|bhai|baji|sir|madam)\b/gi;
const STOPWORDS = new Set(
  "the a an and or but if then else of to in on at for from with by is are was were be been being am do does did have has had can could should would will shall may might must i you he she it we they me my your his her its our their this that these those what when where who whom which why how please hi hello hey thanks thank okay ok yes no not so very just about as into than too also".split(
    " ",
  ),
);

export function cleanText(value) {
  return clean(value);
}

export function languageOf(text) {
  const value = String(text || "");
  const urdu = URDU_SCRIPT.test(value);
  const latinWords = (value.replace(/[\u0600-\u06FF]+/g, " ").match(/[A-Za-z]+/g) || []);
  const romanMatches = (value.match(ROMAN_URDU_WORDS) || []).length;
  const latinCount = latinWords.length;
  if (urdu && latinCount >= 2) return "mixed";
  if (urdu) return "urdu";
  if (latinCount && (romanMatches >= 2 || (latinCount <= 4 && romanMatches >= 1)))
    return "roman_urdu";
  return "english";
}

export function detectedLanguageLabel(text) {
  return {
    english: "English",
    urdu: "Urdu",
    roman_urdu: "Roman Urdu",
    mixed: "Urdu/English mixed",
  }[languageOf(text)] || "English";
}

// Intent patterns deliberately avoid treating "How long is the demo?" as a
// booking request. A booking intent requires a request/action or a bare command.
const INTENTS = [
  {
    name: "opt_out",
    re: /\b(stop|unsubscribe|opt[ -]?out|remove me|do not (contact|message|text)|don['’]?t (contact|message|text)|no more messages|not interested|no thanks|not now)\b|اسٹاپ|پیغام بند/i,
  },
  {
    name: "human",
    re: /\b(human|agent|manager|representative|staff|complaint|complain|refund|lawyer|legal action|emergency|cancel my|talk to (?:a|an|your)? ?(?:person|manager|agent|human|representative)|speak to (?:a|an|your)? ?(?:person|manager|agent|human|representative)|connect me (?:with|to) (?:a|an|your)? ?(?:person|manager|agent|human|representative))\b|انسان|نمائندہ|شکایت|شکوہ/i,
  },
  {
    name: "booking",
    re: /\bbook\s*#?\d{1,9}\b|^\s*slots?\s*[.!?]*$|\b(?:book|schedule|arrange|reserve)(?: me| us)?(?: a| an| your| the)? (?:demo|meeting|call|appointment|slot)\b|\b(?:want|like|request|need|get|show|send)(?: me| us)?(?: a| an| your| the)? (?:demo|meeting|appointment|slot)\b|\b(?:can|could|may) (?:i|we) (?:get|book|schedule|arrange|have)(?: a| an| your| the)? (?:demo|meeting|call|appointment|slot)\b|\b(?:demo|meeting|appointment) (?:please|book|schedule|tomorrow|today|kal|abhi)\b|\bready to (?:book|schedule|start|proceed)\b|ڈیمو|ملاقات|بکنگ|بک کرو|اپوائنٹمنٹ/i,
  },
  {
    name: "purchase",
    re: /\b(ready to buy|buy now|place (?:an )?order|sign up|get started|start now|send (?:me )?(?:an )?invoice|proceed with (?:the )?(?:order|purchase))\b|خریدنا|آرڈر|ابھی خرید/i,
  },
  {
    name: "pricing",
    re: /\b(price|pricing|cost|how much|rate|rates|quote|quotation|charges?|fees?|budget|discount|kitne|kitna|qeemat|qemat)\b|قیمت|کتنے|کتنے کا|ریٹ|ڈسکاؤنٹ/i,
  },
  {
    name: "availability",
    re: /\b(open|opens|opening|opened|hours?|timing|timings|available|availability|closed|close|stock|in stock|kab khul|khula|khulte|band ho|band hai)\b|کھلے|کھلتا|بند|دستیاب|اوقات/i,
  },
  {
    name: "support",
    re: /\b(problem|issue|error|not working|doesn['’]?t work|broken|support|help me|help chahiye|masla|madad)\b|مسئلہ|مدد|خرابی/i,
  },
  {
    name: "discount",
    re: /\b(discount|concession|offer|promo|coupon|negotiate|lower price|less price|kam kar|kam karo|riayat)\b|\b\d+\s*%\s*(?:off|discount)\b|ڈسکاؤنٹ|رعایت|کم کرو/i,
  },
  {
    name: "complaint",
    re: /\b(complaint|complain|angry|frustrat\w*|terrible|worst|scam|fraud|refund|bad service|shikayat|naraz|gussa)\b|شکایت|ناراض|غلط/i,
  },
  {
    name: "cancellation",
    re: /\b(cancel|cancellation|stop my order|cancel my booking|cancel order|kensil|mansookh)\b|منسوخ|کینسل/i,
  },
  {
    name: "follow_up",
    re: /\b(follow[ -]?up|check back|remind me|call me later|contact me later|tomorrow|next week|baad mein|kal baat|dobara rabta)\b|یاد دلانا|کل بات|دوبارہ رابطہ/i,
  },
  {
    name: "service_enquiry",
    re: /\b(service|services|package|packages|solution|automation|erp|pos|website|app|software|clinic|school|hrms|khidmat)\b|سروس|خدمات/i,
  },
  {
    name: "product_enquiry",
    re: /\b(product|products|item|catalog|catalogue|spec|specs|feature|features|demo|trial)\b|پروڈکٹ|مصنوعات/i,
  },
  {
    name: "greeting",
    re: /^\s*(hi|hello|hey|salam|salaam|assalam[ -]?o?[ -]?alaikum|aoa|good (?:morning|afternoon|evening))\b[!. ]*$/i,
  },
  {
    name: "question",
    re: /\?|^\s*(what|when|where|who|whom|which|why|how|can|could|do|does|is|are|will|would|should|kya|kab|kahan|kaise|kitne|kitna)\b|کیا|کب|کہاں|کیسے|کتنے/i,
  },
];

const FINANCIAL_BINDING =
  /\b(discount|concession|waive|waiver|refund|payment plan|instal?l?ments?|credit terms|contract|agreement|invoice|deposit|advance payment|bank details|account number|money back|cheque|check payment)\b|\b\d+\s*%\s*(?:off|discount)\b|\b(?:pkr|rs\.?|usd|inr|\$|£|€)\s*\d[\d,]*\b|\b\d[\d,]*\s*(?:pkr|rs\.?|usd|inr|rupees?|dollars?)\b|ڈسکاؤنٹ|رقم|ادائیگی|معاہدہ|رقم واپس/i;

const NEGATIVE =
  /\b(angry|frustrat\w*|worst|terrible|useless|scam|fraud|complain\w*|refund|cancel|urgent|asap|immediately|unacceptable|disappointed|gussa|naraz|bakwas|faltu)\b|شکایت|ناراض|غلط|فوری|واپس/i;
const POSITIVE =
  /\b(thanks?|thank you|great|awesome|excellent|good|love|interested|perfect|helpful|shukriya|acha|achha|zabardast|behtareen)\b|شکریہ|بہترین|اچھا/i;

export function classifyIntentText(text) {
  const value = clean(text);
  const intents = [];
  for (const intent of INTENTS) if (intent.re.test(value)) intents.push(intent.name);
  const primary = intents[0] || "other";
  return {
    intents,
    primary,
    optOut: intents.includes("opt_out"),
    human: intents.includes("human"),
    booking: intents.includes("booking"),
    purchase: intents.includes("purchase"),
    pricing: intents.includes("pricing"),
    availability: intents.includes("availability"),
    support: intents.includes("support"),
    discount: intents.includes("discount"),
    complaint: intents.includes("complaint"),
    cancellation: intents.includes("cancellation"),
    followUp: intents.includes("follow_up"),
    serviceEnquiry: intents.includes("service_enquiry"),
    productEnquiry: intents.includes("product_enquiry"),
    question: intents.includes("question") || intents.includes("pricing") || intents.includes("availability") || intents.includes("booking") || intents.includes("service_enquiry") || intents.includes("product_enquiry"),
    financialBinding: FINANCIAL_BINDING.test(value),
    sensitive: intents.includes("human") || intents.includes("opt_out") || intents.includes("complaint") || intents.includes("cancellation") || FINANCIAL_BINDING.test(value),
  };
}

export function sentimentOf(text) {
  const value = clean(text);
  const neg = NEGATIVE.test(value);
  const pos = POSITIVE.test(value);
  if (neg && pos) return "mixed";
  if (neg) return "negative";
  if (pos) return "positive";
  return "neutral";
}

export function extractMessages(rows, { now = Date.now() } = {}) {
  const messages = [];
  const duplicates = [];
  const byId = new Map();
  let order = 0;
  for (const row of rows || []) {
    const rawId = String(row?.id ?? "").trim();
    const content = clean(row?.body ?? row?.content ?? "");
    const incoming =
      typeof row?.incoming === "boolean"
        ? row.incoming
        : row?.direction === "incoming";
    const atNumber = Number(row?.at ?? row?.timestamp);
    const at = Number.isFinite(atNumber) && atNumber > 0 ? atNumber : null;
    const hasContent = !!content;
    let confidence = 0.35;
    if (rawId) confidence += 0.3;
    if (hasContent) confidence += 0.2;
    if (at) confidence += 0.15;
    const message = {
      id: rawId || null,
      order: order++,
      direction: incoming ? "incoming" : "outgoing",
      incoming: !!incoming,
      content: content || "[Attachment]",
      at,
      confidence: Math.min(1, Math.round(confidence * 100) / 100),
      failed: !!row?.failed,
      voice: !!row?.voice,
      answeredBy: null,
      unanswered: false,
      answerFor: [],
    };
    if (rawId && byId.has(rawId)) {
      const original = byId.get(rawId);
      if (original.content !== message.content)
        duplicates.push({
          id: rawId,
          reason: "conflicting_duplicate",
          kept: original.content,
          ignored: message.content,
        });
      else duplicates.push({ id: rawId, reason: "duplicate", content: message.content });
      continue;
    }
    if (rawId) byId.set(rawId, message);
    messages.push(message);
  }
  return {
    messages,
    duplicates,
    generatedAt: now,
    complete: messages.every((m) => !!m.id),
  };
}

export function analyzeRows(rows, { now = Date.now(), memory = [] } = {}) {
  const { messages, duplicates, complete } = extractMessages(rows, { now });
  const pending = [];
  for (const message of messages) {
    if (message.incoming) {
      if (!message.failed) pending.push(message);
      continue;
    }
    // An outgoing message resolves every incoming turn since the previous
    // outgoing message. This preserves multi-message unanswered turns.
    for (const inbound of pending) {
      inbound.answeredBy = message.id || message.order;
      inbound.unanswered = false;
      message.answerFor.push(inbound.id || inbound.order);
    }
    pending.length = 0;
  }
  for (const inbound of pending) inbound.unanswered = true;
  const unanswered = messages.filter((m) => m.unanswered);
  const answered = messages.filter((m) => m.incoming && m.answeredBy != null);
  const latestMessage = messages.at(-1) || null;
  const latestIncoming = [...messages].reverse().find((m) => m.incoming) || null;
  const effective = unanswered.length
    ? unanswered
    : latestIncoming
      ? [latestIncoming]
      : messages.filter((m) => m.incoming);
  const focusText = effective.map((m) => m.content).join(" ");
  const language = languageOf(focusText);
  const intent = classifyIntentText(focusText);
  const sentiment = sentimentOf(focusText);
  const previouslyAnsweredQuestions = answered
    .filter((m) => m.content && /[?؟]|\b(what|when|where|how|who|which|why|kya|kab|kahan|kaise)\b|کیا|کب|کہاں|کیسے/i.test(m.content))
    .map((m) => ({
      id: m.id,
      question: m.content,
      answerId: m.answeredBy,
      answer:
        messages.find((x) => (x.id || x.order) === m.answeredBy)?.content || "",
    }));
  const answeredSignatures = new Set(
    previouslyAnsweredQuestions.map((q) => signature(q.question)),
  );
  const repeatedQuestion = unanswered.some(
    (m) => answeredSignatures.has(signature(m.content)) && signature(m.content),
  );
  return {
    messages,
    duplicates,
    complete,
    unanswered,
    previouslyAnsweredQuestions,
    repeatOfAnsweredQuestion: repeatedQuestion,
    latestMessage,
    latestIncoming,
    latestIncomingId: latestIncoming?.id || null,
    language,
    intent,
    sentiment,
    customerMemory: Array.isArray(memory) ? memory : [],
    needsHuman:
      intent.optOut ||
      intent.human ||
      intent.financialBinding ||
      sentiment === "negative" && /refund|cancel|complaint|lawyer|urgent|asap|emergency/i.test(focusText),
    summary: {
      total: messages.length,
      incoming: messages.filter((m) => m.incoming).length,
      outgoing: messages.filter((m) => !m.incoming).length,
      unanswered: unanswered.length,
      duplicates: duplicates.length,
      language,
      intent: intent.primary,
      sentiment,
    },
  };
}

export function signature(text) {
  return clean(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const INTENT_KEYWORDS = {
  pricing: /\b(price|pricing|cost|rate|quote|charges?|fees?|budget|kitne|qeemat|amount|plan)\b|قیمت|کتنے|ریٹ/i,
  availability: /\b(open|opens|opening|hours?|timing|timings|available|availability|closed|slot|time|kab|khula|band)\b|کھلے|اوقات|دستیاب|بند/i,
  booking: /\b(book|booking|slot|demo|meeting|appointment|schedule|confirmed|reserved)\b|بکنگ|ملاقات|ڈیمو/i,
  support: /\b(help|support|fix|resolve|problem|issue|error|working|assist)\b|مدد|مسئلہ/i,
  purchase: /\b(order|buy|purchase|proceed|start|sign up|invoice)\b|خرید|آرڈر/i,
  greeting: /\b(hello|hi|hey|welcome|salam|assalam)\b|سلام/i,
};

// Deterministic guard against invented or financially binding statements.
// `facts` is the approved business knowledge; `documents` are approved training
// snippets; `trusted` bypasses model-output fact checks for deterministic system
// commands (for example a booking confirmation returned by the booking engine).
export function factCheckReply(
  reply,
  {
    facts = "",
    documents = [],
    conversation = [],
    trusted = false,
    bookingConfirmed = false,
  } = {},
) {
  const text = clean(reply);
  const issues = [];
  const warnings = [];
  if (!text) {
    issues.push({ code: "empty_reply", message: "Reply text is empty.", blocking: true });
    return { ok: false, issues, warnings };
  }
  if (trusted) return { ok: true, issues, warnings };
  const knowledge = clean(
    [facts, ...(documents || []).map((d) => d?.extracted_text || d?.text || "")].join(" "),
  );
  const knowledgeLower = knowledge.toLowerCase();

  const moneyTokens = [];
  for (const m of text.matchAll(
    /(?:pkr|rs\.?|usd|inr|gbp|eur|\$|£|€)\s*([0-9][0-9,]*(?:\.[0-9]+)?)|([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:pkr|rs\.?|usd|inr|gbp|eur|rupees?|dollars?|pounds?)/gi,
  )) {
    const token = (m[1] || m[2]).replace(/,/g, "");
    if (token) moneyTokens.push(token);
  }
  const customerMentions = clean(
    (conversation || []).filter((m) => m.role === "Customer").map((m) => m.body).join(" "),
  );
  for (const token of new Set(moneyTokens)) {
    if (!knowledge && !/price|cost|fee|charge/i.test(text)) continue;
    if (!knowledge) continue;
    if (!knowledge.replace(/,/g, "").includes(token))
      issues.push({
        code: "unverified_price",
        message: "Reply mentions an amount that is not in approved business facts.",
        blocking: true,
      });
  }
  if (
    /\b(?:discount|concession|waive|waiver|money back|refund approved|special price|best price|install?ments?)\b|\b\d+\s*%\s*(?:off|discount)\b/i.test(
      text,
    ) &&
    !/\b(discount|concession|waive|waiver|money back|refund|instal?l?ments?)\b|\b\d+\s*%\s*(?:off|discount)\b/i.test(
      knowledgeLower,
    )
  ) {
    issues.push({
      code: "financial_commitment",
      message: "Reply offers financial terms that require human approval.",
      blocking: true,
    });
  }
  if (
    /\b(?:you are booked|you're booked|booking (?:is |was )?confirmed|appointment (?:is |was )?confirmed|slot (?:is |was )?reserved|i (?:have )?booked|confirmed for|booked for you|your (?:demo|call|meeting|appointment) is confirmed)\b/i.test(
      text,
    ) &&
    !bookingConfirmed
  ) {
    issues.push({
      code: "unconfirmed_booking",
      message: "Reply claims a booking without a completed booking transaction.",
      blocking: true,
    });
  }
  // If approved facts state specific opening times, a different explicit time
  // in the reply is a conflict. When facts contain no timing detail, keep the
  // observation as a warning rather than blocking legitimate clarification.
  const timeOf = (value) => {
    const found = [];
    for (const m of value.matchAll(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/gi))
      found.push(m[1].padStart(2, "0") + ":" + (m[2] || "00") + m[3].toLowerCase());
    return found;
  };
  const replyTimes = timeOf(text);
  if (replyTimes.length) {
    const factTimes = timeOf(knowledge);
    const changed = replyTimes.filter((t) => !knowledgeLower.includes(t));
    if (changed.length && factTimes.length)
      issues.push({
        code: "conflicting_hours",
        message: "Reply states opening hours that conflict with approved facts.",
        blocking: true,
      });
    else if (changed.length)
      warnings.push({
        code: "unverified_hours",
        message: "Reply includes a specific time not present in approved facts.",
        blocking: false,
      });
  }

  // Relevance: the reply should address the customer's unanswered turn.
  const customerText = clean(
    (conversation || []).filter((m) => m.role === "Customer").map((m) => m.body).join(" "),
  );
  if (customerText) {
    const customerWords = (customerText.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(
      (w) => !STOPWORDS.has(w),
    );
    const replyWords = new Set(
      (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter((w) => !STOPWORDS.has(w)),
    );
    const intent = classifyIntentText(customerText);
    const keywordHit = (intent.intents || []).some((name) =>
      INTENT_KEYWORDS[name]?.test(text),
    );
    const overlap = customerWords.some(
      (w) =>
        replyWords.has(w) ||
        (w.length >= 5 &&
          [...replyWords].some((r) => r.includes(w.slice(0, 5)) || w.includes(r.slice(0, 5)))),
    );
    const factOverlap = knowledge &&
      (knowledgeLower.match(/[\p{L}\p{N}]{5,}/gu) || []).some((w) => replyWords.has(w));
    if (
      customerWords.length &&
      !overlap &&
      !keywordHit &&
      !factOverlap &&
      !/^(?:yes|no|okay|ok|sure|please|sorry)\b/i.test(text)
    )
      warnings.push({
        code: "low_relevance",
        message: "Reply does not clearly address the latest customer message.",
        blocking: false,
      });
  }
  return { ok: issues.length === 0, issues, warnings };
}

export function analysisForPrompt(analysis) {
  return {
    language: analysis.language,
    languageLabel: detectedLanguageLabel(
      analysis.unanswered.map((m) => m.content).join(" ") ||
        analysis.latestIncoming?.content ||
        "",
    ),
    intent: analysis.intent.primary,
    intents: analysis.intent.intents,
    sentiment: analysis.sentiment,
    unansweredCount: analysis.unanswered.length,
    unanswered: analysis.unanswered.map((m) => ({
      id: m.id,
      at: m.at,
      content: m.content,
      confidence: m.confidence,
    })),
    previouslyAnswered: analysis.previouslyAnsweredQuestions.map((q) => ({
      question: q.question,
      answer: q.answer,
    })),
    repeatOfAnsweredQuestion: analysis.repeatOfAnsweredQuestion,
    needsHuman: analysis.needsHuman,
    financialBinding: analysis.intent.financialBinding,
    summary: analysis.summary,
  };
}

export function buildPromptHistory(rows, { memory = [] } = {}) {
  const analysis = analyzeRows(rows, { memory });
  return {
    analysis,
    prompt: {
      ...analysisForPrompt(analysis),
      customerMemory: analysis.customerMemory,
    },
  };
}
