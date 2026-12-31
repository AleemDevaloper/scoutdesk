const { app, BrowserWindow, session } = require("electron");
const path = require("node:path");
app.setPath("userData", process.env.SD_BROWSER_DATA);
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.whenReady().then(() => {
  const chromeUserAgent =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.8154.108 Safari/537.36";
  const w = new BrowserWindow({
    width: 1220,
    height: 850,
    minWidth: 820,
    minHeight: 600,
    title: "Scoutdesk • WhatsApp",
    icon: path.join(__dirname, "logo.png"),
    autoHideMenuBar: true,
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
    },
  });
  w.webContents.setUserAgent(chromeUserAgent);
  w.removeMenu();
  process.on("message", (m) => {
    if (m === "show") {
      w.restore();
      w.show();
      w.focus();
    }
    if (m === "quit") app.quit();
  });
  process.on("disconnect", () => app.quit());
  w.loadURL("about:blank");
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e, u) => {
    if (new URL(u).origin !== "https://web.whatsapp.com") e.preventDefault();
  });
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) =>
    cb(false),
  );
  session.defaultSession.on("will-download", (e) => e.preventDefault());
  w.on("closed", () => app.quit());
});
