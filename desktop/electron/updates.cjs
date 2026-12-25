// Finds, downloads and installs new versions published on GitHub Releases.
const { app, ipcMain } = require("electron");
const { autoUpdater } = require("electron-updater");

const EVERY = 2 * 60 * 60 * 1000;
const nothingPublished = (error) => /No published versions/.test(error.message);

/** Release notes as plain text, whichever way the release was written. */
const plain = (notes) =>
  (Array.isArray(notes) ? notes.map((n) => n.note).join("\n") : notes ?? "")
    .replace(/<\/(p|li|h\d|ul)>|<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{2,}/g, "\n").trim();

exports.startUpdates = (getWindow) => {
  /** status: off | idle | checking | latest | available | downloading | installing */
  let state = { status: app.isPackaged ? "idle" : "off", current: app.getVersion() };
  const set = (changes) => {
    state = { ...state, ...changes };
    getWindow()?.webContents.send("update:state", state);
  };

  const check = async (asked) => {
    if (["off", "checking", "downloading", "installing"].includes(state.status)) return;
    const before = state.status;
    set({ status: "checking", error: undefined });
    try {
      const result = await autoUpdater.checkForUpdates();
      const checkedAt = Date.now();
      if (result?.isUpdateAvailable) {
        set({ status: "available", version: result.updateInfo.version, notes: plain(result.updateInfo.releaseNotes), checkedAt });
      } else set({ status: "latest", checkedAt });
    } catch (error) {
      if (nothingPublished(error)) return set({ status: "idle", error: asked ? "none" : undefined, checkedAt: Date.now() });
      console.error("Update check failed:", error);
      // A failed background check is nobody's business; one you asked for is.
      set({ status: before, error: asked ? "check" : undefined });
    }
  };

  const install = async () => {
    if (state.status !== "available") return;
    set({ status: "downloading", progress: 0, error: undefined });
    try {
      await autoUpdater.downloadUpdate();
      set({ status: "installing" });
      // Long enough to read that the app is about to be away for a while
      setTimeout(() => autoUpdater.quitAndInstall(true, true), 2500);
    } catch (error) {
      console.error("Update download failed:", error);
      set({ status: "available", error: "download" });
    }
  };

  autoUpdater.autoDownload = false;
  autoUpdater.logger = null;
  autoUpdater.on("error", () => {}); // the calls above already handle it
  autoUpdater.on("download-progress", ({ percent }) => set({ progress: percent }));

  ipcMain.handle("update:get", () => state);
  ipcMain.on("update:check", () => void check(true));
  ipcMain.on("update:install", () => void install());

  if (state.status === "off") return;
  setTimeout(() => void check(false), 4000);
  setInterval(() => void check(false), EVERY);
  // Also when you come back to the app after a while
  app.on("browser-window-focus", () => { if (state.checkedAt && Date.now() - state.checkedAt > EVERY / 4) void check(false); });
};
