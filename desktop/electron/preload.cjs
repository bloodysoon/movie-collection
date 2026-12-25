const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  getTheme: () => ipcRenderer.invoke("theme:get"),
  setTheme: (theme) => ipcRenderer.send("theme:set", theme),
  setOverPicture: (value) => ipcRenderer.send("window:over-picture", value),
  focus: () => ipcRenderer.send("window:focus"),
  getUpdate: () => ipcRenderer.invoke("update:get"),
  checkForUpdate: () => ipcRenderer.send("update:check"),
  installUpdate: () => ipcRenderer.send("update:install"),
  library: {
    ask: (question) => ipcRenderer.invoke("library:ask", question),
    pull: (userId, cloud) => ipcRenderer.invoke("library:pull", userId, cloud),
    pushed: (change) => ipcRenderer.invoke("library:pushed", change),
    profile: () => ipcRenderer.invoke("library:profile"),
    open: (profile) => ipcRenderer.invoke("library:open", profile),
    close: () => ipcRenderer.invoke("library:close"),
    summary: () => ipcRenderer.invoke("library:summary"),
    recovered: () => ipcRenderer.invoke("library:recovered"),
    show: () => ipcRenderer.send("library:show"),
    saveCopy: () => ipcRenderer.invoke("library:save-copy"),
    restore: () => ipcRenderer.invoke("library:restore"),
  },
  onUpdate: (listener) => {
    const handler = (_event, state) => listener(state);
    ipcRenderer.on("update:state", handler);
    return () => ipcRenderer.removeListener("update:state", handler);
  },
  onNavigate: (listener) => {
    const handler = (_event, direction) => listener(direction);
    ipcRenderer.on("nav", handler);
    return () => ipcRenderer.removeListener("nav", handler);
  },
});
