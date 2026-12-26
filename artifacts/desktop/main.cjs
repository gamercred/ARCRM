const { app, BrowserWindow, Menu, shell, dialog } = require("electron");
const { autoUpdater } = require("electron-updater");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
};

let mainWindow = null;
let webServer = null;
let apiProcess = null;
let apiPort = null;
let manualUpdateCheck = false;

function setupAutoUpdater() {
  if (!app.isPackaged) return;

  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("update-available", (info) => {
    if (manualUpdateCheck && mainWindow) {
      dialog.showMessageBox(mainWindow, {
        type: "info",
        title: "Update Available",
        message: `Version ${info.version} is downloading in the background.`,
        detail: "You will be prompted to restart once the download finishes.",
      });
    }
  });

  autoUpdater.on("download-progress", (progress) => {
    if (mainWindow && typeof progress.percent === "number") {
      mainWindow.setProgressBar(Math.max(0, Math.min(1, progress.percent / 100)));
    }
  });

  autoUpdater.on("update-not-available", () => {
    if (manualUpdateCheck && mainWindow) {
      dialog.showMessageBox(mainWindow, {
        type: "info",
        title: "No Updates Available",
        message: `You are running the latest version (${app.getVersion()}).`,
      });
      manualUpdateCheck = false;
    }
  });

  autoUpdater.on("update-downloaded", async (info) => {
    manualUpdateCheck = false;
    if (!mainWindow) return;
    mainWindow.setProgressBar(-1);
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "info",
      buttons: ["Restart & Update", "Later"],
      defaultId: 0,
      cancelId: 1,
      title: "Update Ready",
      message: `CollectBase AR CRM ${info.version} has been downloaded.`,
      detail: "Restart the application now to install the update.",
    });
    if (response === 0) {
      autoUpdater.quitAndInstall();
    }
  });

  autoUpdater.on("error", (err) => {
    if (mainWindow) mainWindow.setProgressBar(-1);
    if (manualUpdateCheck && mainWindow) {
      dialog.showErrorBox(
        "Update Check Failed",
        err instanceof Error ? err.message : String(err),
      );
      manualUpdateCheck = false;
    }
  });

  autoUpdater.checkForUpdates().catch(() => {});
}

function checkForUpdatesManually() {
  if (!app.isPackaged) {
    dialog.showMessageBox(mainWindow, {
      type: "info",
      title: "Updates Disabled in Dev",
      message: "Auto-updates only run in the packaged .exe build.",
    });
    return;
  }
  manualUpdateCheck = true;
  autoUpdater.checkForUpdates().catch(() => {});
}

function getWebRoot() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "web");
  }
  return path.resolve(__dirname, "..", "ar-crm", "dist", "public");
}

function getApiEntry() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "api", "index.mjs");
  }
  return path.resolve(__dirname, "..", "api-server", "dist", "index.mjs");
}

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key) out[key] = val;
  }
  return out;
}

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = http.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}

async function startOptionalApiServer() {
  const apiEntry = getApiEntry();
  if (!fs.existsSync(apiEntry)) return;

  const userEnv = loadEnvFile(path.join(app.getPath("userData"), ".env"));
  const resourceEnv = app.isPackaged
    ? loadEnvFile(path.join(process.resourcesPath, ".env"))
    : loadEnvFile(path.resolve(__dirname, "..", "..", ".env"));
  const mergedEnv = { ...resourceEnv, ...userEnv, ...process.env };

  // api-server requires DATABASE_URL to connect to Postgres; skip if not configured
  if (!mergedEnv.DATABASE_URL) {
    return;
  }

  apiPort = await findFreePort();
  apiProcess = spawn(process.execPath, [apiEntry], {
    env: {
      ...mergedEnv,
      ELECTRON_RUN_AS_NODE: "1",
      PORT: String(apiPort),
      NODE_ENV: "production",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  apiProcess.on("exit", () => {
    apiProcess = null;
  });
}

function proxyToApi(req, res) {
  if (!apiPort) {
    if (req.url === "/api/healthz") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, mode: "desktop-supabase" }));
      return;
    }
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        error: "Local API server is not configured (DATABASE_URL not set).",
      }),
    );
    return;
  }

  const proxyReq = http.request(
    {
      hostname: "127.0.0.1",
      port: apiPort,
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: `127.0.0.1:${apiPort}` },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 500, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on("error", () => {
    res.writeHead(502, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "API backend unavailable" }));
  });

  req.pipe(proxyReq);
}

function startWebServer() {
  const webRoot = getWebRoot();
  const indexHtml = path.join(webRoot, "index.html");

  if (!fs.existsSync(indexHtml)) {
    throw new Error(`Built frontend not found at ${indexHtml}`);
  }

  return new Promise((resolve, reject) => {
    webServer = http.createServer((req, res) => {
      const reqUrl = (req.url || "/").split("?")[0];

      if (reqUrl.startsWith("/api/") || reqUrl === "/api") {
        proxyToApi(req, res);
        return;
      }

      const safePath = path.normalize(reqUrl).replace(/^(\.\.[/\\])+/, "");
      let filePath = path.join(webRoot, safePath === "/" ? "index.html" : safePath);

      if (!filePath.startsWith(webRoot)) {
        res.writeHead(403);
        res.end("Forbidden");
        return;
      }

      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        // SPA fallback for client-side wouter routes
        filePath = indexHtml;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || "application/octet-stream";

      fs.readFile(filePath, (err, data) => {
        if (err) {
          res.writeHead(500);
          res.end("Internal Server Error");
          return;
        }
        res.writeHead(200, { "Content-Type": contentType });
        res.end(data);
      });
    });

    webServer.listen(0, "127.0.0.1", () => {
      const addr = webServer.address();
      resolve(addr.port);
    });
    webServer.on("error", reject);
  });
}

function createWindow(port) {
  const iconPath = path.join(__dirname, "icon.png");

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: "CollectBase — AR CRM",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    backgroundColor: "#ffffff",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Clean desktop menu (File / View / Window)
  const template = [
    {
      label: "File",
      submenu: [
        {
          label: "Check for Updates...",
          click: () => checkForUpdatesManually(),
        },
        { type: "separator" },
        { role: "reload" },
        { role: "forceReload" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://127.0.0.1")) {
      return { action: "allow" };
    }
    shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      await startOptionalApiServer();
      const port = await startWebServer();
      createWindow(port);
      setupAutoUpdater();
    } catch (err) {
      dialog.showErrorBox(
        "CollectBase AR CRM — Startup Error",
        err instanceof Error ? err.message : String(err),
      );
      app.quit();
    }
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  if (webServer) {
    webServer.close();
    webServer = null;
  }
  if (apiProcess) {
    apiProcess.kill();
    apiProcess = null;
  }
});
