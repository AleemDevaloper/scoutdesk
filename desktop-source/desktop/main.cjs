const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  nativeImage,
  shell,
  ipcMain,
} = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  { fork } = require("node:child_process");
const root = path.dirname(__dirname),
  icon = path.join(__dirname, "logo.png");
/** Must match the shortcut metadata written by desktop/setup.nsi and the release manifest. */
const APP_USER_MODEL_ID = "com.scoutdesk.desktop";
const baseHome =
  process.env.SD_TEST_HOME ||
  path.join(app.getPath("appData"), "Scoutdesk Desktop");
const { publicActivationError, sanitizeActivationStatus } = require("./error-policy.cjs");
const profiles = require("./profiles.cjs")(app, baseHome),
  home = profiles.home;
fs.mkdirSync(home, { recursive: true });
app.setPath("userData", home);
app.setAppUserModelId(APP_USER_MODEL_ID);

const { loadConfig } = require("./licensing/config.cjs");
const { SecureStore } = require("./licensing/secure-store.cjs");
const { defaultDpapi } = require("./licensing/dpapi.cjs");
const { ActivationService } = require("./licensing/activation-service.cjs");
const { createAiBridge } = require("./ai-bridge.cjs");
const licenseConfig = loadConfig({
  configPath: path.join(__dirname, "cloud-config.json"),
});
const licensing = new ActivationService({ home, config: licenseConfig });
const aiBridge = createAiBridge({ service: licensing });
const privateSettings = new SecureStore(path.join(home, "private-settings"), defaultDpapi());

function customerAiSettings() {
  const value = privateSettings.readJson("customer-ai") || {};
  if (value.provider !== "OpenRouter" || !/^sk-or-[A-Za-z0-9_-]{24,200}$/.test(String(value.apiKey || ""))) return null;
  return {
    provider: "OpenRouter",
    apiKey: String(value.apiKey),
    model: String(value.model || "openrouter/free"),
    visionModel: String(value.visionModel || ""),
    visualEnabled: value.visualEnabled !== false,
  };
}

function sendCustomerAiSettings(settings = customerAiSettings()) {
  if (!worker?.connected) return;
  worker.send({ type: "customer-ai", settings: settings ? {
    provider: settings.provider,
    apiKey: settings.apiKey,
    model: settings.model,
    visionModel: settings.visionModel,
    visualEnabled: settings.visualEnabled,
  } : null });
}
/** Provider secrets that must never be handed to the local worker in managed mode. */
const STRIPPED_WORKER_ENV = [
  "OPENROUTER_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "GROQ_API_KEY",
  "OLLAMA_MODEL",
];

let worker,
  win,
  activationWin,
  tray,
  quit = false,
  failures = 0,
  heartbeat = 0,
  loaded = false,
  checked = false,
  validationTimer = null,
  validating = false,
  aiBridgeInfo = null,
  updates = null,
  signingOutForExpiredLicense = false;

const port = process.env.SD_TEST_HOME
  ? 29856
  : require("crypto").randomInt(32000, 61000);
app.commandLine.appendSwitch("remote-debugging-port", String(port));
app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
app.commandLine.appendSwitch("disable-background-timer-throttling");
app.commandLine.appendSwitch("disable-renderer-backgrounding");
app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
const url = "http://127.0.0.1:4719";
const dock = require("./dock.cjs")(
  home,
  () => win,
  () => worker,
  url,
);
const hasFullWorkspaceAccess = (status = licensing.status()) =>
  Boolean(status?.canOpenWorkspace && status?.mode === "full");

function showWindow(target) {
  if (!target || target.isDestroyed()) return;
  if (target.isMinimized()) target.restore();
  target.show();
  target.focus();
}

const show = () => {
  if (!hasFullWorkspaceAccess()) {
    showActivation();
    return;
  }
  if (!win || win.isDestroyed()) createWindow();
  showWindow(win);
};

app.on("window-all-closed", () => {});
const sendAlert = require("./alerts.cjs")(home, () => win, show, url, icon);

/* ------------------------------------------------------------------ *
 * IPC sender validation
 * ------------------------------------------------------------------ */

function activationPagePath() {
  return path.resolve(__dirname, "activation.html");
}

function isActivationSender(event) {
  if (!activationWin || activationWin.isDestroyed()) return false;
  if (event.sender !== activationWin.webContents) return false;
  const frame = event.senderFrame;
  if (!frame || frame !== activationWin.webContents.mainFrame) return false;
  try {
    const parsed = new URL(frame.url);
    if (parsed.protocol !== "file:") return false;
    const pathname = decodeURIComponent(parsed.pathname).replace(/^\/([A-Za-z]:)/, "$1");
    return path.resolve(pathname).toLowerCase() === activationPagePath().toLowerCase();
  } catch {
    return false;
  }
}

function isWorkspaceSender(event) {
  if (!win || win.isDestroyed()) return false;
  if (event.sender !== win.webContents) return false;
  const frame = event.senderFrame;
  if (!frame || frame !== win.webContents.mainFrame) return false;
  try {
    return new URL(frame.url).origin === url;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * Licence helpers
 * ------------------------------------------------------------------ */

function fmtDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString(undefined, { dateStyle: "medium" });
}

function openPortal(page) {
  let target = licenseConfig.portalUrl;
  try {
    const parsed = new URL(target);
    if (!["http:", "https:"].includes(parsed.protocol)) return;
    if (page === "register" || page === "forgot") parsed.searchParams.set("mode", page);
    if (page === "devices") parsed.searchParams.set("tab", "devices");
    target = parsed.toString();
  } catch {
    return;
  }
  void shell.openExternal(target).catch(() => {});
}

/** Each organisation gets its own local SQLite file; the default database is only used before activation. */
function workspaceDbPath(status) {
  const raw = String(status?.activation?.organizationId || "local");
  const orgKey = raw.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64) || "local";
  const dir = path.join(home, "data", "orgs", orgKey);
  fs.mkdirSync(dir, { recursive: true });
  const dbFile = path.join(dir, "scoutdesk.db");
  const legacy = path.join(home, "data", "scoutdesk.db");
  if (!fs.existsSync(dbFile) && orgKey !== "local" && fs.existsSync(legacy)) {
    // A pre-activation workspace is adopted (copied, never moved) on first activation.
    try {
      fs.copyFileSync(legacy, dbFile);
    } catch (error) {
      console.warn("Workspace seed copy skipped", error.message);
    }
  }
  return dbFile;
}

function refreshTray(status = licensing.status()) {
  if (!tray) return;
  const a = status.activation;
  let label = "Licence: not activated";
  if (status.canOpenWorkspace) {
    if (status.phase === "active") label = `Licence: ${a.planName || "Active"} · expires ${fmtDate(a.expiresAt)}`;
    else if (status.phase === "offline_grace") label = `Licence: offline grace until ${fmtDate(a.offlineUntil)}`;
    else label = "Licence: restricted (read-only)";
  }
  if (typeof tray.setToolTip === "function") {
    tray.setToolTip("Scoutdesk • " + (worker ? (status.canOpenWorkspace ? "Licensed" : "Worker online") : status.canOpenWorkspace ? "Worker offline" : "Activation required"));
  }
  if (typeof tray.setContextMenu !== "function") return;
  const licenceItems = status.canOpenWorkspace
    ? [
        { label: "Validate licence now", click: () => void validateLicence("manual") },
        { label: "Activation & licence…", click: () => showActivation() },
      ]
    : [{ label: "Activate Scoutdesk…", click: () => showActivation() }];
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label, enabled: false },
      { label: "Open Scoutdesk", click: show },
      { label: "Manage subscription / renew", click: () => openPortal() },
      ...licenceItems,
      { type: "separator" },
      { label: "Switch workspace · " + profiles.name, submenu: profiles.menu() },
      { label: "Open private data folder", click: () => shell.openPath(home) },
      {
        label: "Restart worker",
        click: () => {
          failures = 0;
          if (worker) shutdown();
          else if (hasFullWorkspaceAccess()) launch();
        },
      },
      { type: "separator" },
      { label: "Quit Scoutdesk", click: () => app.quit() },
    ]),
  );
}

async function onLicenseChanged(status = licensing.status()) {
  if (activationWin && !activationWin.isDestroyed()) {
    try {
      activationWin.webContents.send("sd:activation:status", status);
    } catch { /* Window may be closing. */ }
  }
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
    try {
      win.webContents.send("sd:license:changed", status);
    } catch { /* Window may be closing. */ }
  }
  if (worker?.connected) {
    try {
      worker.send({ type: "license", env: licensing.workerEnv() });
    } catch { /* Worker exited between checks. */ }
  }
  refreshTray(status);
  if (!hasFullWorkspaceAccess(status)) {
    // Stop WhatsApp work and remove the authenticated workspace as soon as
    // the signed lease or cached licence term is no longer active.
    failures = 0;
    checked = false;
    loaded = false;
    if (worker) shutdown();
    if (win && !win.isDestroyed()) {
      win.removeAllListeners("close");
      win.destroy();
      win = null;
    }
    showActivation();
    if (status.canOpenWorkspace && status.mode !== "full" && !signingOutForExpiredLicense) {
      signingOutForExpiredLicense = true;
      try { await licensing.signOut(); }
      finally { signingOutForExpiredLicense = false; }
    }
  } else {
    signingOutForExpiredLicense = false;
  }
}

async function validateLicence(reason = "periodic") {
  const before = licensing.status();
  if (!before.canOpenWorkspace) {
    refreshTray(before);
    return before;
  }
  if (validating) return licensing.status();
  validating = true;
  try {
    await licensing.validateNow();
  } catch (error) {
    console.warn("Licence validation failed", error?.message || error);
  } finally {
    validating = false;
  }
  const after = licensing.status();
  if (before.phase !== after.phase) {
    console.log(`Licence state: ${before.phase} → ${after.phase} (${reason})`);
  }
  await onLicenseChanged(after);
  return after;
}

function scheduleValidation() {
  if (validationTimer) clearInterval(validationTimer);
  const minutes = Math.max(1, Number(licenseConfig.validateIntervalMinutes) || 15);
  validationTimer = setInterval(() => {
    void validateLicence("periodic");
  }, minutes * 60000);
  validationTimer.unref?.();
}

/* ------------------------------------------------------------------ *
 * Activation window
 * ------------------------------------------------------------------ */

function showActivation() {
  if (activationWin && !activationWin.isDestroyed()) {
    showWindow(activationWin);
    try {
      activationWin.webContents.send("sd:activation:status", licensing.status());
    } catch { /* ignore */ }
    return activationWin;
  }
  activationWin = new BrowserWindow({
    width: 1020,
    height: 700,
    minWidth: 760,
    minHeight: 600,
    title: "Scoutdesk · Activation",
    icon,
    backgroundColor: "#070d1c",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "activation-preload.cjs"),
      nodeIntegration: false,
      sandbox: true,
      contextIsolation: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  activationWin.setMenuBarVisibility(false);
  activationWin.once("ready-to-show", () => showWindow(activationWin));
  activationWin.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  activationWin.webContents.on("will-navigate", (e, target) => {
    if (!target.startsWith("file:")) e.preventDefault();
  });
  activationWin.on("closed", () => {
    activationWin = null;
    // Closing the wizard without a usable licence leaves nothing to run: exit from the tray.
    if (!quit && !hasFullWorkspaceAccess()) app.quit();
  });
  activationWin.loadFile(path.join(__dirname, "activation.html"));
  return activationWin;
}

function enterWorkspace() {
  if (!hasFullWorkspaceAccess()) return;
  if (activationWin && !activationWin.isDestroyed()) activationWin.close();
  if (!win || win.isDestroyed()) createWindow();
  showWindow(win);
  if (!worker) launch();
}

async function activateIntoWorkspace() {
  await validateLicence("activation");
  const status = licensing.status();
  if (hasFullWorkspaceAccess(status)) enterWorkspace();
  return status;
}

function registerActivationIpc() {
  const handle = (action, fn) => {
    ipcMain.handle("sd:activation:" + action, async (event, payload) => {
      if (!isActivationSender(event)) {
        return { ok: false, error: { code: "forbidden", message: "Untrusted IPC sender." } };
      }
      try {
        let data = await fn(payload && typeof payload === "object" ? payload : {});
        if (data && typeof data === "object" && "lastError" in data) {
          data = sanitizeActivationStatus(data);
        }
        return { ok: true, data };
      } catch (error) {
        // Log full diagnostics here only; the renderer receives a safe message.
        console.error(`[scoutdesk] activation IPC "${action}" failed:`, error);
        return {
          ok: false,
          error: publicActivationError(error),
        };
      }
    });
  };

  handle("status", async () => licensing.status());
  handle("login", async ({ email, password }) => {
    await licensing.login(String(email || ""), String(password || ""));
    return licensing.status();
  });
  handle("activateAccount", async () => {
    await licensing.activateForSignedInAccount({});
    return activateIntoWorkspace();
  });
  handle("register", async (payload) => licensing.register(payload));
  handle("activateKey", async ({ licenseKey, label }) => {
    await licensing.activateWithLicenseKey(String(licenseKey || ""), {
      label: label ? String(label) : undefined,
    });
    return activateIntoWorkspace();
  });
  handle("startDemo", async ({ organizationId, label }) => {
    await licensing.startDemo({
      organizationId: organizationId || undefined,
      label: label ? String(label) : undefined,
    });
    return activateIntoWorkspace();
  });
  handle("retryPending", async () => {
    await licensing.retryPendingActivation();
    return activateIntoWorkspace();
  });
  handle("validate", async () => validateLicence("manual"));
  handle("signOut", async () => licensing.signOut());
  handle("deactivate", async () => licensing.deactivateCurrentDevice());
  handle("openPortal", async ({ page }) => {
    openPortal(page);
    return licensing.status();
  });
  handle("openWorkspace", async () => {
    enterWorkspace();
    return licensing.status();
  });
  handle("hide", async () => {
    if (licensing.status().canOpenWorkspace && activationWin && !activationWin.isDestroyed()) activationWin.hide();
    return licensing.status();
  });

  // Workspace renderer: sanitised licence status only, strictly validated sender.
  ipcMain.handle("sd:license:status", async (event) => {
    if (!isWorkspaceSender(event)) throw new Error("Untrusted IPC sender");
    return sanitizeActivationStatus(licensing.status());
  });
  ipcMain.handle("sd:license:validate", async (event) => {
    if (!isWorkspaceSender(event)) throw new Error("Untrusted IPC sender");
    return validateLicence("manual");
  });
  ipcMain.handle("sd:license:portal", async (event) => {
    if (!isWorkspaceSender(event)) throw new Error("Untrusted IPC sender");
    openPortal();
    return { ok: true };
  });
  ipcMain.handle("sd:license:activate", async (event) => {
    if (!isWorkspaceSender(event)) throw new Error("Untrusted IPC sender");
    showActivation();
    return licensing.status();
  });
  ipcMain.handle("sd:ai:provider:get", async (event) => {
    if (!isWorkspaceSender(event)) throw new Error("Untrusted IPC sender");
    const saved = customerAiSettings();
    return {
      provider: saved?.provider || (licensing.status().activation ? "Scoutdesk AI" : "OpenRouter"),
      configured: Boolean(saved),
      model: saved?.model || "openrouter/free",
      visionModel: saved?.visionModel || "",
      visualEnabled: saved?.visualEnabled ?? true,
    };
  });
  ipcMain.handle("sd:ai:provider:save", async (event, input = {}) => {
    if (!isWorkspaceSender(event)) throw new Error("Untrusted IPC sender");
    if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid AI provider settings.");
    if (input.provider === "Scoutdesk AI") {
      privateSettings.remove("customer-ai");
      sendCustomerAiSettings(null);
      return { provider: licensing.status().activation ? "Scoutdesk AI" : "Off", configured: false };
    }
    if (input.provider !== "OpenRouter") throw new Error("Choose Scoutdesk AI or OpenRouter.");
    const prior = customerAiSettings();
    const apiKey = String(input.apiKey || prior?.apiKey || "").trim();
    const model = String(input.model || prior?.model || "openrouter/free").trim();
    const visionModel = String(input.visionModel ?? prior?.visionModel ?? "").trim();
    if (!/^sk-or-[A-Za-z0-9_-]{24,200}$/.test(apiKey)) throw new Error("Enter a valid OpenRouter API key.");
    if (!/^[A-Za-z0-9][A-Za-z0-9._:/-]{1,119}$/.test(model)) throw new Error("Enter a valid OpenRouter model ID.");
    if (visionModel && !/^[A-Za-z0-9][A-Za-z0-9._:/-]{1,119}$/.test(visionModel)) throw new Error("Enter a valid vision model ID.");
    const settings = {
      provider: "OpenRouter", apiKey, model, visionModel,
      visualEnabled: typeof input.visualEnabled === "boolean" ? input.visualEnabled : (prior?.visualEnabled ?? true),
    };
    privateSettings.writeJson("customer-ai", settings);
    sendCustomerAiSettings(settings);
    return { provider: settings.provider, configured: true, model: settings.model, visionModel: settings.visionModel, visualEnabled: settings.visualEnabled };
  });
}

/* ------------------------------------------------------------------ *
 * Workspace window + worker
 * ------------------------------------------------------------------ */

function createWindow() {
  win = new BrowserWindow({
    width: 1410,
    height: 900,
    minWidth: 860,
    minHeight: 610,
    title: "Scoutdesk · " + profiles.name,
    icon,
    backgroundColor: "#f3f7fc",
    webPreferences: {
      backgroundThrottling: false,
      preload: path.join(__dirname, "preload.cjs"),
      nodeIntegration: false,
      sandbox: true,
      contextIsolation: true,
    },
  });
  win.on("resize", () => dock.layout());
  win.webContents.on("did-start-navigation", (_e, _u, _same, main) => {
    if (main) dock.hide();
  });
  win.webContents.on("before-input-event", (e, input) => {
    if (input.control && ["+", "-", "=", "0"].includes(input.key))
      e.preventDefault();
  });
  win.on("close", (e) => {
    console.log("close to tray", !quit);
    if (!quit) {
      e.preventDefault();
      dock.hide();
      win.hide();
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", (e, u) => {
    if (!u.startsWith(url + "/")) e.preventDefault();
  });
  win.webContents.on("render-process-gone", () => {
    if (!quit) win.reload();
  });
  win.webContents.on("did-fail-load", (_e, _code, desc, failedURL, isMain) => {
    if (!quit && isMain && failedURL.startsWith(url)) {
      const q = new URLSearchParams({
        code: "CONNECTION ERROR",
        title: "Unable to load Scoutdesk workspace",
        detail: desc || "The local server did not respond on port 4719.",
      });
      win.loadFile(path.join(__dirname, "error.html"), { search: q.toString() });
    }
  });

  if (checked && hasFullWorkspaceAccess()) win.loadURL(url);
  else win.loadFile(path.join(__dirname, "loading.html"));
}

function launch() {
  if (quit || worker) return;
  const status = licensing.status();
  if (!hasFullWorkspaceAccess(status)) {
    showActivation();
    return;
  }
  const managed = Boolean(status.activation);
  const node = path.join(
    root,
    process.platform === "win32" ? "node.exe" : "node",
  );
  const env = {
    ...process.env,
    PORT: "4719",
    SD_DESKTOP: process.execPath,
    SD_ENGINE: "electron",
    SD_PROFILE: profiles.name,
    SD_PORT: String(port),
    SD_DOCK_KEY: dock.key,
    CHROME_PATH:
      process.platform === "win32"
        ? path.join(root, "research", "chrome-headless-shell.exe")
        : process.env.CHROME_PATH,
    SHOW_BROWSER: "0",
    DB_PATH: workspaceDbPath(status),
    ...licensing.workerEnv(),
  };
  if (managed) {
    // The cloud AI gateway is the only AI path for a licensed workspace.
    for (const key of STRIPPED_WORKER_ENV) delete env[key];
    // Only forward these non-secret visual preferences from the local worker
    // config. Provider keys remain stripped and the cloud assignment chooses
    // the model for managed accounts.
    try {
      const config = fs.readFileSync(path.join(home, ".env"), "utf8");
      const visual = config.match(/^\s*(?:export\s+)?SD_VISUAL_AI\s*=\s*([01])\s*$/m)?.[1];
      env.SD_VISUAL_AI = visual === "0" ? "0" : "1";
      delete env.SD_VISION_MODEL;
    } catch {
      env.SD_VISUAL_AI = "1";
      delete env.SD_VISION_MODEL;
    }
    if (aiBridgeInfo) {
      env.SD_AI_GATEWAY_URL = aiBridgeInfo.url;
      env.SD_AI_GATEWAY_KEY = aiBridgeInfo.key;
    }
  }
  const personalAi = customerAiSettings();
  if (personalAi) {
    env.SD_CUSTOM_AI_PROVIDER = personalAi.provider;
    env.OPENROUTER_API_KEY = personalAi.apiKey;
    env.OPENROUTER_MODEL = personalAi.model;
    env.SD_VISION_MODEL = personalAi.visionModel;
    env.SD_VISUAL_AI = personalAi.visualEnabled ? "1" : "0";
  } else {
    delete env.SD_CUSTOM_AI_PROVIDER;
  }
  const child = (worker = fork(path.join(root, "server.js"), [], {
    cwd: home,
    execPath: fs.existsSync(node) || app.isPackaged ? node : process.platform === "win32" ? "node.exe" : "node",
    // A managed workspace does not load a local .env, so user-edited provider keys cannot bypass the gateway.
    execArgv: managed ? [] : ["--env-file-if-exists=.env"],
    env,
    silent: true,
    windowsHide: true,
  }));
  heartbeat = Date.now();
  if (process.env.SD_TEST_HOME) {
    child.stdout.pipe(process.stdout);
    child.stderr.pipe(process.stderr);
  } else {
    child.stdout.resume();
    child.stderr.resume();
  }
  child.on("message", (msg) => {
    if (msg?.alert === "handover") {
      sendAlert("handover");
      return;
    }
    if (msg?.desk) {
      void dock.message(child, msg);
      return;
    }
    heartbeat = Date.now();
    if (msg === "ready") {
      checked = true;
      if (child.connected) {
        try {
          child.send({ type: "license", env: licensing.workerEnv() });
        } catch { /* ignore */ }
      }
      if (!win || win.isDestroyed()) return;
      if (!loaded || win.webContents.getURL() !== url + "/") {
        loaded = true;
        win.loadURL(url).catch(() => (loaded = false));
      } else win.reload();
      void validateLicence("startup");
      refreshTray();
      setTimeout(() => {
        if (worker === child) failures = 0;
      }, 60000).unref();
    }
  });
  child.once("error", () => {
    if (!quit)
      dialog.showErrorBox(
        "Scoutdesk",
        "Worker failed to start. Reinstall the desktop package.",
      );
  });
  child.once("exit", () => {
    dock.destroy();
    dock.hide();
    worker = null;
    if (quit) return;
    if (!hasFullWorkspaceAccess()) {
      refreshTray();
      return;
    }
    refreshTray();
    if (++failures <= 3) setTimeout(launch, 2000 * failures);
    else if (win && !win.isDestroyed()) {
      const q = new URLSearchParams({
        code: "WORKER STOPPED · PORT 4719",
        title: "Local worker stopped unexpectedly",
        detail:
          "Close any previous Scoutdesk server using port 4719, then right-click the tray icon and select Restart worker.",
      });
      win.loadFile(path.join(__dirname, "error.html"), { search: q.toString() });
    } else
      dialog.showErrorBox(
        "Scoutdesk",
        "Worker stopped. Close any previous Scoutdesk server using port 4719. Then select Restart worker from the tray.",
      );
  });
}

function shutdown() {
  if (worker?.connected) worker.send("shutdown");
  const old = worker;
  setTimeout(() => {
    if (worker && worker === old) worker.kill();
  }, 7000).unref();
}

if (process.platform === "win32" && !app.requestSingleInstanceLock())
  app.quit();
else {
  app.on("second-instance", show);
  app.on("before-quit", (e) => {
    quit = true;
    if (worker) {
      e.preventDefault();
      if (!app.__sdQuitting) {
        app.__sdQuitting = true;
        worker.once("exit", () => app.quit());
        shutdown();
      }
    }
  });
  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    if (process.platform === "win32") {
      const programs = path.join(
        app.getPath("appData"),
        "Microsoft",
        "Windows",
        "Start Menu",
        "Programs",
      );
      // Current per-app Start Menu folder plus the legacy flat shortcut created by older builds.
      for (const relative of [path.join("Scoutdesk", "Scoutdesk.lnk"), "Scoutdesk.lnk"]) {
        const link = path.join(programs, relative);
        try {
          if (
            fs.existsSync(link) &&
            path.resolve(shell.readShortcutLink(link).target).toLowerCase() ===
              path.resolve(process.execPath).toLowerCase()
          )
            shell.writeShortcutLink(link, "update", {
              target: process.execPath,
              appUserModelId: APP_USER_MODEL_ID,
            });
        } catch {}
      }
    }
    try {
      aiBridgeInfo = await aiBridge.start();
    } catch (error) {
      console.warn("AI bridge could not start", error.message);
      aiBridgeInfo = null;
    }
    registerActivationIpc();
    licensing.onChange((status) => {
      void onLicenseChanged(status);
    });
    const linuxTestTray = process.platform === "linux" && process.env.SD_TEST_HOME;
    tray = linuxTestTray
      ? { setToolTip: () => {} }
      : new Tray(nativeImage.createFromPath(icon).resize({ width: 24, height: 24 }));
    tray.on("click", show);
    tray.on("double-click", show);
    refreshTray();
    updates = require("./updates.cjs").start(app, home, dialog, shell, {
      channel: licenseConfig.channel,
      onMandatory: () => {
        setTimeout(() => app.quit(), 1500);
      },
    });
    scheduleValidation();
    if (hasFullWorkspaceAccess()) {
      enterWorkspace();
    } else {
      showActivation();
      const current = licensing.status();
      if (current.canOpenWorkspace && current.mode !== "full") {
        signingOutForExpiredLicense = true;
        void licensing.signOut().finally(() => { signingOutForExpiredLicense = false; });
      }
    }
    setInterval(() => {
      if (worker && Date.now() - heartbeat > 90000) worker.kill();
    }, 15000).unref();
    setInterval(() => {
      const current = licensing.status();
      if (!hasFullWorkspaceAccess(current)) void onLicenseChanged(current);
    }, 30000).unref();
  });
  app.on("will-quit", () => {
    if (validationTimer) clearInterval(validationTimer);
    try {
      updates?.stop?.();
    } catch {}
    void aiBridge.close();
  });
}
