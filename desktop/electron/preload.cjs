const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("desktop", {
  getTheme: () => ipcRenderer.invoke("theme:get"),
  setTheme: (theme) => ipcRenderer.send("theme:set", theme),
  focus: () => ipcRenderer.send("window:focus"),
  onNavigate: (listener) => {
    const handler = (_event, direction) => listener(direction);
    ipcRenderer.on("nav", handler);
    return () => ipcRenderer.removeListener("nav", handler);
  },
});
