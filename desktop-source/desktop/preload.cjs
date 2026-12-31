const { contextBridge, ipcRenderer } = require("electron");

const licenseListeners = new Set();
ipcRenderer.on("sd:license:changed", (_event, status) => {
  for (const listener of licenseListeners) {
    try {
      listener(status);
    } catch {
      /* A broken listener must not affect licence updates. */
    }
  }
});

contextBridge.exposeInMainWorld("scoutDesktop", {
  alerts: (action) => ipcRenderer.invoke("sd:alerts", action),
  bounds: (box) => ipcRenderer.send("desk:bounds", box),
  // Licence status is sanitised in the main process. Tokens, device keys and provider
  // credentials are never exposed over this bridge or to renderer JavaScript.
  license: {
    status: () => ipcRenderer.invoke("sd:license:status"),
    validate: () => ipcRenderer.invoke("sd:license:validate"),
    openPortal: () => ipcRenderer.invoke("sd:license:portal"),
    openActivation: () => ipcRenderer.invoke("sd:license:activate"),
    onChange(listener) {
      if (typeof listener !== "function") return () => {};
      licenseListeners.add(listener);
      return () => licenseListeners.delete(listener);
    },
  },
  ai: {
    provider: () => ipcRenderer.invoke("sd:ai:provider:get"),
    saveProvider: (settings) => ipcRenderer.invoke("sd:ai:provider:save", settings),
  },
});
