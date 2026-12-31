const { app, ipcMain, WebContentsView, session } = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  { randomUUID } = require("node:crypto");
module.exports = function dock(home, getWindow, getWorker, origin) {
  let view,
    box,
    validUntil = 0,
    marker;
  const key = randomUUID();
  const folder = path.join(
    home,
    "data",
    fs.existsSync(path.join(home, "data", "browser62-link-v2"))
      ? "browser62-link-v2"
      : "browser6",
  );
  const chromeUserAgent =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" +
    process.versions.chrome +
    " Safari/537.36";
  let mode;
  function switchMode(layout) {
    const child = getWorker();
    if (child?.connected && mode !== layout) {
      child.send({ marker, layout });
      mode = layout;
    }
  }
  function hide() {
    box = null;
    if (view && !view.webContents.isDestroyed()) {
      view.setBounds({ x: 0, y: 0, width: 1200, height: 810 });
      view.setVisible(false);
      switchMode("background");
    }
  }
  function layout() {
    const win = getWindow();
    if (!view || !win || win.isDestroyed() || view.webContents.isDestroyed())
      return;
    if (
      !box ||
      Date.now() > validUntil ||
      win.webContents.getURL() !== origin + "/"
    ) {
      hide();
      return;
    }
    const [width, height] = win.getContentSize();
    const x = Math.max(0, Math.round(box.x)),
      y = Math.max(0, Math.round(box.y));
    const w = Math.min(width - x, Math.floor(box.width)),
      h = Math.min(height - y, Math.floor(box.height));
    if (w < 220 || h < 120) {
      hide();
      return;
    }
    if (!win.contentView.children.includes(view))
      win.contentView.addChildView(view);
    const bounds = { x, y, width: w, height: h };
    const old = view.getBounds();
    if (old.x !== x || old.y !== y || old.width !== w || old.height !== h)
      view.setBounds(bounds);
    const zoom = Math.max(0.64, Math.min(1, w / 940));
    if (Math.abs(view.webContents.getZoomFactor() - zoom) > 0.015)
      view.webContents.setZoomFactor(zoom);
    view.setVisible(true);
    switchMode("front");
  }
  setInterval(() => {
    if (box && Date.now() > validUntil) hide();
  }, 2000).unref();
  ipcMain.on("desk:bounds", (e, b) => {
    const win = getWindow();
    if (
      !win ||
      win.isDestroyed() ||
      e.sender !== win.webContents ||
      e.senderFrame !== win.webContents.mainFrame ||
      e.senderFrame.url !== origin + "/"
    )
      return;
    if (
      !b ||
      b.ticket !== key ||
      ![b.x, b.y, b.width, b.height].every(Number.isFinite)
    ) {
      hide();
      return;
    }
    validUntil = Date.now() + 14000;
    box = b;
    layout();
  });
  function destroy() {
    const v = view;
    view = null;
    if (v && !v.webContents.isDestroyed()) {
      const w = getWindow();
      if (w && !w.isDestroyed()) w.contentView.removeChildView(v);
      v.webContents.close({ waitForBeforeUnload: false });
    }
  }
  async function open() {
    destroy();
    fs.mkdirSync(folder, { recursive: true });
    const profile = session.fromPath(folder);
    profile.setUserAgent(chromeUserAgent);
    profile.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
    profile.setPermissionCheckHandler(() => false);
    if (!profile.__desk) {
      profile.__desk = true;
      profile.on("will-download", (e) => e.preventDefault());
    }
    mode = null;
    marker = "desk-" + randomUUID();
    const v = (view = new WebContentsView({
      webPreferences: {
        session: profile,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
        webSecurity: true,
      },
    }));
    const parent = getWindow();
    if (parent && !parent.isDestroyed()) parent.contentView.addChildView(v);
    v.setVisible(false);
    const wc = v.webContents;
    wc.setUserAgent(chromeUserAgent);
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    for (const name of ["will-navigate", "will-redirect"])
      wc.on(name, (event, u) => {
        if (new URL(u).origin !== "https://web.whatsapp.com")
          event.preventDefault();
      });
    wc.on("render-process-gone", () => {
      if (view === v) destroy();
    });
    wc.on("destroyed", () => {
      if (view === v) view = null;
    });
    v.setBounds({ x: 0, y: 0, width: 1200, height: 810 });
    await wc.loadURL("data:text/html," + marker);
    layout();
    return marker;
  }
  return {
    key,
    hide,
    destroy,
    layout,
    async message(child, m) {
      if (child !== getWorker() || !m?.desk) return;
      try {
        if (m.desk === "release") {
          if (marker === m.marker) destroy();
          return;
        }
        if (m.desk !== "acquire") return;
        const id = await open();
        if (child.connected) child.send({ dock: m.id, marker: id });
      } catch (e) {
        if (child.connected) child.send({ dock: m.id, error: e.message });
      }
    },
  };
};
