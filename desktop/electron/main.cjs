const { app, BrowserWindow, Menu, ipcMain, nativeTheme, protocol, screen, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const DEV_URL = !app.isPackaged ? process.env.MC_DEV_URL : undefined;
const DIST = (!app.isPackaged && process.env.MC_DIST) || path.join(__dirname, "..", "dist");
const TITLEBAR_HEIGHT = 48;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
};

// A real origin (instead of file://) gives the app stable localStorage, which
// is where Supabase keeps the session.
protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } },
]);

app.setAppUserModelId("com.sergiu.moviecollection");

/* ── Preferences ─────────────────────────────────────────────── */

const prefsFile = () => path.join(app.getPath("userData"), "window.json");

function readPrefs() {
  try {
    return JSON.parse(fs.readFileSync(prefsFile(), "utf8"));
  } catch {
    return {};
  }
}

let prefs = {};

function savePrefs(changes) {
  prefs = { ...prefs, ...changes };
  try {
    fs.writeFileSync(prefsFile(), JSON.stringify(prefs));
  } catch (error) {
    console.error("Could not save window preferences:", error);
  }
}

/** Ignore a saved position that is no longer on any connected display. */
function visibleBounds(bounds) {
  if (!bounds) return null;
  const onScreen = screen.getAllDisplays().some(({ workArea: a }) =>
    bounds.x < a.x + a.width - 80 && bounds.x + bounds.width > a.x + 80 &&
    bounds.y >= a.y - 8 && bounds.y < a.y + a.height - 80
  );
  return onScreen ? bounds : null;
}

/* ── Window ──────────────────────────────────────────────────── */

let win = null;

const chrome = () =>
  nativeTheme.shouldUseDarkColors
    ? { background: "#111113", symbols: "#ffffff" }
    : { background: "#f5f5f7", symbols: "#1d1d1f" };

function openExternal(url) {
  try {
    if (new URL(url).protocol === "https:") void shell.openExternal(url);
  } catch {
    /* not a URL */
  }
}

function createWindow() {
  const saved = visibleBounds(prefs.bounds);
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const colors = chrome();

  win = new BrowserWindow({
    width: Math.min(1360, width),
    height: Math.min(880, height),
    ...saved,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: "Movie Collection",
    icon: path.join(__dirname, "..", "build", "icon.ico"),
    backgroundColor: colors.background,
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#00000000", symbolColor: colors.symbols, height: TITLEBAR_HEIGHT },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  if (prefs.maximized) win.maximize();
  win.once("ready-to-show", () => win.show());

  const remember = () => {
    if (win.isMinimized() || win.isFullScreen()) return;
    savePrefs({ maximized: win.isMaximized(), bounds: win.getNormalBounds() });
  };
  win.on("close", remember);
  win.on("closed", () => { win = null; });

  // Side buttons on the mouse
  win.on("app-command", (_event, command) => {
    if (command === "browser-backward") win.webContents.send("nav", "back");
    if (command === "browser-forward") win.webContents.send("nav", "forward");
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (new URL(url).origin === new URL(win.webContents.getURL()).origin) return;
    event.preventDefault();
    openExternal(url);
  });

  // Chromium has no built-in context menu for text fields
  win.webContents.on("context-menu", (_event, params) => {
    if (!params.isEditable && !params.selectionText) return;
    Menu.buildFromTemplate(
      params.isEditable
        ? [
            { role: "undo" }, { role: "redo" }, { type: "separator" },
            { role: "cut", enabled: params.editFlags.canCut },
            { role: "copy", enabled: params.editFlags.canCopy },
            { role: "paste", enabled: params.editFlags.canPaste },
            { type: "separator" }, { role: "selectAll" },
          ]
        : [{ role: "copy" }]
    ).popup({ window: win });
  });

  void win.loadURL(DEV_URL ?? "app://movies/index.html");
}

/* ── App lifecycle ───────────────────────────────────────────── */

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });

  app.whenReady().then(() => {
    prefs = readPrefs();
    if (["light", "dark", "system"].includes(prefs.theme)) nativeTheme.themeSource = prefs.theme;
    if (!DEV_URL) Menu.setApplicationMenu(null);

    protocol.handle("app", async (request) => {
      const { pathname } = new URL(request.url);
      const file = path.normalize(path.join(DIST, decodeURIComponent(pathname)));
      if (!file.startsWith(path.normalize(DIST) + path.sep)) return new Response(null, { status: 403 });
      try {
        const body = await fs.promises.readFile(file);
        return new Response(body, {
          headers: { "content-type": MIME[path.extname(file)] ?? "application/octet-stream" },
        });
      } catch {
        return new Response(null, { status: 404 });
      }
    });

    const allowed = new Set(["notifications", "clipboard-sanitized-write"]);
    session.defaultSession.setPermissionRequestHandler((_wc, permission, done) => done(allowed.has(permission)));
    session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowed.has(permission));

    nativeTheme.on("updated", () => {
      const colors = chrome();
      win?.setBackgroundColor(colors.background);
      win?.setTitleBarOverlay({ color: "#00000000", symbolColor: colors.symbols, height: TITLEBAR_HEIGHT });
    });

    ipcMain.handle("theme:get", () => nativeTheme.themeSource);
    ipcMain.on("theme:set", (_event, theme) => {
      if (!["light", "dark", "system"].includes(theme)) return;
      nativeTheme.themeSource = theme;
      savePrefs({ theme });
    });
    ipcMain.on("window:focus", () => {
      if (win?.isMinimized()) win.restore();
      win?.show();
      win?.focus();
    });

    createWindow();
  });

  app.on("window-all-closed", () => app.quit());
}
