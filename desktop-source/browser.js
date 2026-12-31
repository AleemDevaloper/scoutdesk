import { chromium } from "playwright";
import { lookup } from "node:dns/promises";
import https from "node:https";
import ip from "ipaddr.js";
import { ai, research } from "./services.js";
export const practice = "https://harbour.example/";
export function valid(raw) {
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.username ||
    u.password ||
    u.port ||
    !/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname) ||
    /\.(local|internal|localhost)$/.test(u.hostname)
  )
    throw Error("Use a public HTTPS website.");
  u.hash = "";
  return u;
}
const domain = (u) => u.hostname.replace(/^www\./, "");
const fixture = (contact) =>
  "<style>body{margin:9%;font:24px Arial;color:#162d44}h1{color:#006758}a{color:#006758}</style><title>Harbour Heating</title><h1>Harbour Heating</h1><p>Boiler servicing and plumbing in Leicester.</p>" +
  (contact
    ? "<p>Enquiries: hello@harbour.example</p><p>+44 7700 900123</p>"
    : '<a href="/contact">Contact our team</a>');
export async function html(u, asset = false) {
  if (u.hostname === "harbour.example")
    return fixture(u.pathname === "/contact");
  const { address } = await lookup(u.hostname, { family: 4 });
  if (ip.parse(address).range() !== "unicast")
    throw Error("Private address blocked");
  return new Promise((resolve, reject) => {
    const req = https.get(
      u,
      {
        agent: false,
        family: 4,
        lookup: (_h, _o, cb) => cb(null, address, 4),
        headers: {
          "user-agent": "Scoutdesk/2.0 (public business research)",
          accept: "text/html",
        },
        signal: AbortSignal.timeout(12000),
      },
      (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          res.destroy();
          resolve({ redirect: new URL(res.headers.location, u).href });
          return;
        }
        if (
          res.statusCode !== 200 ||
          (!asset && !res.headers["content-type"]?.includes("text/html"))
        ) {
          res.destroy();
          reject(
            Error("Website returned " + res.statusCode + " or a non-HTML page"),
          );
          return;
        }
        let chunks = [],
          size = 0;
        res.on("data", (chunk) => {
          size += chunk.length;
          if (size > 3000000) res.destroy(Error("Page exceeds 3 MB"));
          else chunks.push(chunk);
        });
        res.on("error", reject);
        res.on("end", () =>
          resolve(
            asset
              ? {
                  body: Buffer.concat(chunks),
                  contentType:
                    res.headers["content-type"] || "application/octet-stream",
                }
              : Buffer.concat(chunks).toString(),
          ),
        );
      },
    );
    req.on("error", reject);
  });
}
export async function launch() {
  return chromium.launch({
    headless: process.env.SHOW_BROWSER !== "1",
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : process.env.SD_DESKTOP ? {channel:"chrome"} : {}),
  });
}
export async function inspect(
  browser,
  url,
  goal,
  useAI,
  record,
  stopped,
  model = ai,
) {
  const root = valid(url),
    context = await browser.newContext({
      javaScriptEnabled: false,
      serviceWorkers: "block",
      acceptDownloads: false,
      viewport: { width: 1024, height: 640 },
    });
  try {
    const page = await context.newPage();
    let failure = "",
      requests = 0,
      finalURL = "";
    await context.route("**/*", async (route) => {
      try {
        const r = route.request();
        if (
          r.resourceType() !== "document" ||
          r.frame() !== page.mainFrame() ||
          ++requests > 8
        )
          return await route.abort();
        let u = valid(r.url());
        if (domain(u) !== domain(root))
          throw Error("Off-site navigation blocked");
        let doc = await html(u);
        while (doc.redirect) {
          if (++requests > 8) throw Error("Too many redirects");
          const next = valid(doc.redirect);
          if (domain(next) !== domain(root))
            throw Error("Off-site redirect blocked");
          u = next;
          doc = await html(u);
        }
        finalURL = u.href;
        await route.fulfill({
          contentType: "text/html; charset=utf-8",
          headers: {
            "Content-Security-Policy":
              "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'",
          },
          body: doc,
        });
      } catch (err) {
        failure = err.message;
        await route.abort().catch(() => {});
      }
    });
    let next = root.href,
      seen = new Set(),
      result = {
        name: "",
        source: next,
        email: "",
        phone: "",
        notes: "",
        sample: root.hostname.endsWith(".example"),
      };
    for (let step = 0; step < 4 && !stopped(); step++) {
      if (seen.has(next)) break;
      await page
        .goto(next, { waitUntil: "domcontentloaded", timeout: 20000 })
        .catch((err) => {
          throw Error(failure || err.message.split("\n")[0]);
        });
      await page.waitForTimeout(400);
      const current = finalURL || page.url();
      seen.add(current);
      const data = await page.evaluate(
        (base) => ({
          title: document.title || document.querySelector("h1")?.innerText,
          text: document.body.innerText.slice(0, 45000),
          links: Array.from(document.links)
            .slice(0, 400)
            .map((a) => ({
              label: a.innerText.trim().slice(0, 80),
              url: (() => {
                try {
                  return new URL(a.getAttribute("href"), base).href;
                } catch {
                  return "";
                }
              })(),
            })),
        }),
        current,
      );
      const text =
        data.text +
        " " +
        data.links
          .filter((a) => /^(mailto|tel):/.test(a.url))
          .map((a) => a.url.split("?")[0])
          .join(" ");
      if (!result.name)
        result.name = (data.title || domain(root))
          .split(/ [|–-] /)[0]
          .slice(0, 125);
      let mail = text.match(/[a-z0-9_.+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0];
      let phone = text
        .match(/(?:\+|\b0)(?:[ ()\d.-]){8,21}\d/)?.[0]
        ?.replace(/\D/g, "");
      if (phone && !/^\d{7,15}$/.test(phone)) phone = "";
      if (mail && !result.email) {
        result.email = mail.toLowerCase();
        result.source = current;
      }
      if (phone && !result.phone) {
        result.phone = phone;
        if (!result.email) result.source = current;
      }
      let links = [];
      for (let a of data.links) {
        try {
          let u = valid(a.url);
          if (
            domain(u) === domain(root) &&
            !seen.has(u.href) &&
            !links.some((x) => x.url === u.href) &&
            !/(logout|unsubscribe|delete|checkout|login|cart)/i.test(u.pathname)
          )
            links.push({ url: u.href, label: a.label });
        } catch {}
      }
      links.sort(
        (a, b) =>
          Number(/contact|about/i.test(b.url + b.label)) -
          Number(/contact|about/i.test(a.url + a.label)),
      );
      record(
        "Read " + current,
        await page.screenshot({ type: "jpeg", quality: 65 }),
      );
      if (stopped()) break;
      if (useAI) {
        const input = {
          goal,
          current,
          previous: result.notes,
          text: data.text.slice(0, 5500),
          links: links.slice(0, 30),
          foundEmail: !!result.email,
        };
        let plan =
          model === ai
            ? await research(input)
            : await model(
                "Choose a same-site link to research the goal. Return JSON {next: zero-based integer link index or -1 to finish, summary: short factual answer so far, company: company name}. Stop when answered.",
                input,
              );
        result.notes = String(plan.summary || "").slice(0, 1000);
        if (plan.company) result.name = String(plan.company).slice(0, 125);
        if (
          !Number.isInteger(plan.next) ||
          plan.next < 0 ||
          plan.next >= Math.min(links.length, 30)
        )
          break;
        next = links[plan.next].url;
        record("AI selected " + next);
      } else {
        if (result.email) break;
        next = links.find((a) =>
          /contact|about|get.in.touch/i.test(a.label + a.url),
        )?.url;
        if (!next) break;
      }
    }
    return result;
  } finally {
    await context.close().catch(() => {});
  }
}
