const defaultOffer =
  "Business software, AI integration and automation, ERP, HRMS, retail POS, school management, custom software and websites";
export const zylvooCompanyProfile = {
  senderName: "Zylvoo Team",
  businessName: "Zylvoo",
  businessType: "Business software and AI automation",
  businessWebsite: "https://zylvoo.com",
  businessEmail: "contact@zylvoo.com",
  businessPhone: "+923035617399",
  humanContact: "contact@zylvoo.com",
  targetAudience:
    "SMEs and mid-sized organizations in Pakistan and suitable international B2B markets.",
  offer: defaultOffer,
  businessInfo:
    "Zylvoo is a Pakistan-based business software and AI automation company with an international B2B outlook. It helps SMEs and mid-sized organizations improve operational clarity and reduce repetitive work through business software, practical automation and long-term technology support. Publicly listed solution areas: Accounting ERP and inventory; AI integration and automation; HRMS, attendance and payroll; retail POS; school management; custom software development; and custom website development. Work can include business discovery, modular implementation, configuration, integration and migration assessment, testing and user training, go-live planning, and ongoing support, depending on the agreed scope. Explain the difference between existing product capabilities, configuration, integration, and custom development. Do not invent prices, delivery dates, compliance claims, features, customer references, or guarantees; confirm scope with a human. Ask concise questions about the organization's workflow, current systems, team size, location, priorities and timeline. Official website: https://zylvoo.com. Official business contact: contact@zylvoo.com and +92 303 5617399.",
  whatsappOpeningMessage:
    "Hello, this is Zylvoo. We help growing organizations improve business operations with Business software, AI integration and automation, ERP, HRMS, retail POS, school management, custom software and websites. Would a brief overview of our solution areas be useful?",
  whatsappFollowupMessage:
    "Hello from Zylvoo. Is there a business workflow or software project your team would like us to assess? Reply STOP to opt out.",
};
const textFields = {
  adminName: 120,
  senderName: 120,
  businessName: 180,
  businessType: 160,
  businessWebsite: 500,
  businessEmail: 180,
  businessPhone: 80,
  targetAudience: 800,
  offer: 1200,
  businessInfo: 4000,
  humanContact: 180,
  whatsappOpeningMessage: 1500,
  whatsappFollowupMessage: 1500,
};

function defaults() {
  const configuredLimit = Number(process.env.WA_DAILY_LIMIT || 25);
  return {
    adminName: process.env.ADMIN_NAME || "",
    senderName: process.env.SENDER || zylvooCompanyProfile.senderName,
    businessName:
      process.env.BUSINESS_NAME || zylvooCompanyProfile.businessName,
    businessType:
      process.env.BUSINESS_TYPE || zylvooCompanyProfile.businessType,
    businessWebsite:
      process.env.BUSINESS_WEBSITE || zylvooCompanyProfile.businessWebsite,
    businessEmail:
      process.env.BUSINESS_EMAIL || zylvooCompanyProfile.businessEmail,
    businessPhone:
      process.env.BUSINESS_PHONE || zylvooCompanyProfile.businessPhone,
    targetAudience:
      process.env.TARGET_AUDIENCE || zylvooCompanyProfile.targetAudience,
    offer: process.env.OFFER || defaultOffer,
    businessInfo: zylvooCompanyProfile.businessInfo,
    humanContact: zylvooCompanyProfile.humanContact,
    whatsappOpeningMessage: zylvooCompanyProfile.whatsappOpeningMessage,
    whatsappCampaignDelayValue: 30,
    whatsappCampaignDelayUnit: "seconds",
    whatsappFollowupEnabled: false,
    whatsappFollowupDelayHours: 24,
    whatsappFollowupSource: "template",
    whatsappFollowupMessage: zylvooCompanyProfile.whatsappFollowupMessage,
    replyScore: 30,
    interestScore: 65,
    hotScore: 95,
    whatsappDailyLimit:
      Number.isInteger(configuredLimit) &&
      configuredLimit >= 1 &&
      configuredLimit <= 30
        ? configuredLimit
        : 25,
  };
}

export function settingsStore(db) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL)",
  );
  const known = new Set([
    ...Object.keys(textFields),
    "whatsappCampaignDelayValue",
    "whatsappCampaignDelayUnit",
    "whatsappDailyLimit",
    "whatsappFollowupEnabled",
    "whatsappFollowupDelayHours",
    "whatsappFollowupSource",
  ]);

  function get() {
    const result = defaults();
    for (const row of db.prepare("select key,value from app_settings").all())
      if (known.has(row.key)) result[row.key] = row.value;
    for (const k of ["replyScore", "interestScore", "hotScore"])
      result[k] = Number(result[k]);
    result.whatsappDailyLimit = Number(result.whatsappDailyLimit);
    result.whatsappFollowupEnabled =
      result.whatsappFollowupEnabled === true ||
      result.whatsappFollowupEnabled === "true";
    result.whatsappFollowupDelayHours = Number(
      result.whatsappFollowupDelayHours,
    );
    return result;
  }

  function apply(profile) {
    process.env.ADMIN_NAME = profile.adminName;
    process.env.SENDER = profile.senderName;
    process.env.BUSINESS_NAME = profile.businessName;
    process.env.BUSINESS_TYPE = profile.businessType;
    process.env.BUSINESS_WEBSITE = profile.businessWebsite;
    process.env.BUSINESS_EMAIL = profile.businessEmail;
    process.env.BUSINESS_PHONE = profile.businessPhone;
    process.env.TARGET_AUDIENCE = profile.targetAudience;
    process.env.OFFER = profile.offer;
    process.env.BUSINESS_INFO = profile.businessInfo;
    process.env.HUMAN_CONTACT = profile.humanContact;
    process.env.WA_DAILY_LIMIT = String(profile.whatsappDailyLimit);
  }

  function save(input = {}) {
    const profile = get();
    if (String(input.whatsappOpeningMessage ?? "").length > 1500)
      throw Error("Opening message must be 1500 characters or less.");
    for (const [key, max] of Object.entries(textFields))
      profile[key] = String(input[key] ?? "")
        .trim()
        .slice(0, max);
    if (/\{(?:name|city)\}/i.test(profile.whatsappOpeningMessage))
      throw Error(
        "Use one company-wide opening message without individual name or city placeholders.",
      );
    for (const k of ["replyScore", "interestScore", "hotScore"]) {
      const n = Number(input[k] ?? profile[k]);
      if (!Number.isInteger(n) || n < 0 || n > 100)
        throw Error("Scores must be 0–100");
      profile[k] = n;
    }
    if (
      profile.replyScore >= profile.interestScore ||
      profile.interestScore >= profile.hotScore
    )
      throw Error(
        "Use increasing scores for replies, interest and buying intent.",
      );
    if (
      input.whatsappFollowupEnabled !== undefined &&
      typeof input.whatsappFollowupEnabled !== "boolean"
    )
      throw Error("Follow-up enabled must be on or off.");
    profile.whatsappFollowupEnabled =
      input.whatsappFollowupEnabled === undefined
        ? profile.whatsappFollowupEnabled
        : input.whatsappFollowupEnabled;
    const followupDelay = Number(
      input.whatsappFollowupDelayHours ?? profile.whatsappFollowupDelayHours,
    );
    if (
      !Number.isInteger(followupDelay) ||
      followupDelay < 1 ||
      followupDelay > 720
    )
      throw Error("WhatsApp follow-up delay must be from 1 to 720 hours.");
    profile.whatsappFollowupDelayHours = followupDelay;
    profile.whatsappFollowupSource =
      input.whatsappFollowupSource ?? profile.whatsappFollowupSource;
    if (!["template", "ai"].includes(profile.whatsappFollowupSource))
      throw Error("Choose a saved template or an AI-drafted follow-up.");
    if (
      profile.whatsappFollowupEnabled &&
      profile.whatsappFollowupSource === "template" &&
      !profile.whatsappFollowupMessage.trim()
    )
      throw Error(
        "Write and save a follow-up message template before enabling follow-ups.",
      );
    if (/\{(?:name|city)\}/i.test(profile.whatsappFollowupMessage))
      throw Error(
        "Use company-wide follow-up copy without individual name or city placeholders.",
      );
    const delay = Number(
      input.whatsappCampaignDelayValue ?? profile.whatsappCampaignDelayValue,
    );
    const unit =
      input.whatsappCampaignDelayUnit ?? profile.whatsappCampaignDelayUnit;
    if (
      !Number.isInteger(delay) ||
      delay < 1 ||
      delay > 1440 ||
      !["seconds", "minutes", "hours"].includes(unit)
    )
      throw Error("Invalid campaign delay");
    profile.whatsappCampaignDelayValue = delay;
    profile.whatsappCampaignDelayUnit = unit;
    const cap = Number(input.whatsappDailyLimit);
    if (!Number.isInteger(cap) || cap < 1 || cap > 30)
      throw Error("Daily WhatsApp first-contact limit must be from 1 to 30.");
    profile.whatsappDailyLimit = cap;
    if (profile.businessWebsite) {
      let site;
      try {
        site = new URL(profile.businessWebsite);
      } catch {
        throw Error("Enter a valid business website URL.");
      }
      if (!["http:", "https:"].includes(site.protocol))
        throw Error("Business website must use HTTP or HTTPS.");
    }

    db.exec("BEGIN IMMEDIATE");
    try {
      const upsert = db.prepare(
        "insert into app_settings(key,value) values(?,?) on conflict(key) do update set value=excluded.value",
      );
      for (const [key, value] of Object.entries(profile))
        upsert.run(key, String(value));
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    apply(profile);
    return profile;
  }

  apply(get());
  return { get, save };
}
