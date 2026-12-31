const { Notification, ipcMain } = require("electron"),
  fs = require("fs"),
  path = require("path");
module.exports = (home, window, show, origin, icon) => {
  const file = path.join(home, "desktop-alerts.json");
  let enabled = null;
  try {
    enabled = JSON.parse(fs.readFileSync(file, "utf8")) === true;
  } catch {}
  const live = new Set(),
    recent = new Map();
  function fire(kind) {
    if (!enabled || !Notification.isSupported()) return false;
    if (kind !== "test" && Date.now() - (recent.get(kind) || 0) < 10000)
      return true;
    recent.set(kind, Date.now());
    const n = new Notification({
      title: "Scoutdesk",
      icon,
      body:
        kind === "due"
          ? "Follow-ups are due. Open Sales desk."
          : kind === "test"
            ? "Desktop notifications are enabled."
            : "A customer needs attention. Open Handovers.",
    });
    live.add(n);
    n.on("click", show);
    n.on("failed", () => live.delete(n));
    n.on("close", () => live.delete(n));
    n.show();
    return true;
  }
  ipcMain.handle("sd:alerts", (e, action) => {
    const w = window();
    if (
      !w ||
      w.isDestroyed() ||
      e.sender !== w.webContents ||
      e.senderFrame !== w.webContents.mainFrame ||
      e.senderFrame.url !== origin + "/"
    )
      throw Error("Untrusted frame");
    if (action === "status") return enabled;
    if (["on", "off"].includes(action)) {
      const on = action === "on";
      if (on && !Notification.isSupported())
        throw Error(
          "Desktop notifications are not supported on this computer.",
        );
      fs.writeFileSync(file, JSON.stringify(on));
      enabled = on;
      if (!on) for (const n of live) n.close();
      return enabled;
    }
    if (["due", "handover", "test"].includes(action)) return fire(action);
  });
  return fire;
};
