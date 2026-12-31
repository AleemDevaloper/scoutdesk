import { NETWORK_MESSAGE, publicClientError } from "../error-policy.js";
export const pages = [
    "Overview",
    "Leads",
    "WhatsApp",
    "Sales email",
    "Activity",
    "Settings",
    "AI assistant",
    "Business training",
    "Handovers",
    "Users & access",
    "Trash",
    "Sales desk",
    "Conversations",
    ...(window.scoutDesktop ? ["WhatsApp live"] : []),"AI memory","AI Control Center",
  ],
  stages = [
    "New",
    "Drafted",
    "Contacted",
    "Replied",
    "Qualified",
    "Demo Requested",
    "Booked",
    "Converted",
    "Lost",
    "Blocked",
  ];
export const leadStageLabel = (stage) =>
  ({
    Drafted: "New · draft saved",
    Contacted: "Messaged / contacted",
    Replied: "In conversation",
  })[stage] || stage;
export const icons = [
  "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6",
  "M3 21v-2a6 5 0 0 1 12 0v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M18 8v6 M15 11h6",
  "M4 17a9 9 0 1 1 4 3l-6 2z M8 8q1 6 8 8",
  "M3 6h18 M8 6V4h8v2m-11 0 1 15h12l1-15 M10 11v6 M14 11v6",
  "M2 4h20v16H2z M2 5l10 8 10-8",
  "M21 12a9 9 0 1 1-9-9 M12 7v6l4 2",
  "M3 7h5m4 0h9M3 17h9m4 0h5M12 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0M16 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0",
  "M4 5h16v11H8l-4 4z M8 9h8 M8 12h5",
];
export async function api(path, body) {
  let res;
  try {
    res = await fetch(
      "/" + path,
      body === undefined
        ? {}
        : {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify(body),
          },
    );
  } catch {
    const error = Error(NETWORK_MESSAGE);
    error.status = 0;
    error.code = "network_error";
    throw error;
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok || !data || typeof data !== "object") {
    throw publicClientError(res.status, data);
  }
  return data;
}
export function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
export function csv(leads) {
  const keys = [
    "name",
    "city",
    "email",
    "phone",
    "source",
    "stage",
    "notes",
    "sample",
    "emailOK",
    "waOK",
    "waOutcome",
    "webAttempted",
    "responded",
    "interested",
    "interestReason",
    "aiAnswers",
    "lastIncoming",
  ];
  const text = [keys, ...leads.map((l) => keys.map((k) => l[k]))]
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            String(v ?? "")
              .replace(/^(\s*[=+@-])/, "'$1")
              .replaceAll('"', '""') +
            '"',
        )
        .join(","),
    )
    .join("\r\n");
  download("Scoutdesk.csv", "\ufeff" + text, "text/csv");
}
export function vcf(leads) {
  const text = leads
    .filter(
      (l) =>
        !l.sample && l.stage !== "Blocked" && /^[1-9]\d{6,14}$/.test(l.phone),
    )
    .map((l) => {
      const n = l.name.replace(/[\r\n;,\\]/g, " ");
      return [
        "BEGIN:VCARD",
        "VERSION:3.0",
        "FN:" + n,
        "N:" + n + ";;;;",
        "TEL;TYPE=CELL:+" + l.phone,
        "END:VCARD",
        "",
      ].join("\r\n");
    })
    .join("");
  if (!text) throw Error("No international contacts to export.");
  download("Scoutdesk-Contacts.vcf", text, "text/vcard");
}
