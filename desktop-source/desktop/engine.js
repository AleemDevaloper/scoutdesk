import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
export async function embedded() {
  if (!process.send || !process.env.SD_PORT)
    throw Error("Start Scoutdesk from the desktop shortcut.");
  const id = randomUUID();
  const marker = await new Promise((resolve, reject) => {
    function finish(m) {
      if (m?.dock !== id) return;
      clearTimeout(timer);
      process.off("message", finish);
      if (m.error) reject(Error(m.error));
      else resolve(m.marker);
    }
    const timer = setTimeout(
      () => finish({ dock: id, error: "Browser panel failed to start" }),
      20000,
    );
    process.on("message", finish);
    process.send({ desk: "acquire", id });
  });
  let browser;
  const release = () => {
    if (process.connected) process.send({ desk: "release", marker });
  };
  try {
    browser = await chromium.connectOverCDP(
      "http://127.0.0.1:" + process.env.SD_PORT,
      { timeout: 15000, noDefaults: true },
    );
    const locate = () =>
      browser
        .contexts()
        .flatMap((c) => c.pages())
        .find((p) => p.url() === "data:text/html," + marker);
    for (let n = 0; n < 50 && !locate(); n++)
      await new Promise((r) => setTimeout(r, 100));
    const page = locate();
    if (!page) throw Error("Could not attach to the dedicated WhatsApp panel");
    await page.addInitScript(() => {
      const chromeUserAgent =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.8154.108 Safari/537.36";
      Object.defineProperty(Navigator.prototype, "userAgent", {
        configurable: true,
        get: () => chromeUserAgent,
      });
      Object.defineProperty(Navigator.prototype, "appVersion", {
        configurable: true,
        get: () => chromeUserAgent.replace(/^Mozilla\//, ""),
      });
    });
    const control = await page.context().newCDPSession(page);
    async function resize(msg) {
      if (msg.marker !== marker || !msg.layout) return;
      try {
        if (msg.layout === "background")
          await control.send("Emulation.setDeviceMetricsOverride", {
            width: 1200,
            height: 810,
            deviceScaleFactor: 1,
            mobile: false,
          });
        else await control.send("Emulation.clearDeviceMetricsOverride");
      } catch {}
    }
    process.on("message", resize);
    if (await page.evaluate(() => innerWidth < 200))
      await resize({ marker, layout: "background" });
    const ctx = new EventEmitter();
    ctx.docked = true;
    ctx.pages = () => [page];
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      process.off("message", resize);
      ctx.emit("close");
      release();
      void browser.close().catch(() => {});
    };
    ctx.close = ctx.shutdown = async () => close();
    ctx.route = (...args) => page.route(...args);
    page.once("close", close);
    browser.once("disconnected", close);
    return ctx;
  } catch (e) {
    release();
    await browser?.close().catch(() => {});
    throw e;
  }
}
