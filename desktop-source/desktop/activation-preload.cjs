"use strict";
const { contextBridge, ipcRenderer } = require("electron");

const ACTIONS = new Set([
  "status",
  "login",
  "register",
  "activateAccount",
  "activateKey",
  "startDemo",
  "retryPending",
  "validate",
  "signOut",
  "deactivate",
  "openPortal",
  "openWorkspace",
  "hide",
]);

contextBridge.exposeInMainWorld("scoutActivation", {
  async invoke(action, payload) {
    if (!ACTIONS.has(action)) throw new Error("Unsupported action.");
    const result = await ipcRenderer.invoke("sd:activation:" + action, payload ?? {});
    if (result && result.ok === false) {
      const error = new Error((result.error && result.error.message) || "Request failed.");
      error.code = (result.error && result.error.code) || "error";
      throw error;
    }
    return result ? result.data : result;
  },
  onStatus(listener) {
    if (typeof listener !== "function") return () => {};
    const handler = (_event, status) => listener(status);
    ipcRenderer.on("sd:activation:status", handler);
    return () => ipcRenderer.removeListener("sd:activation:status", handler);
  },
});
