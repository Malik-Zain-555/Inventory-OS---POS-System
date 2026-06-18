"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { app, BrowserWindow, Menu, ipcMain, protocol, shell, dialog } = require("electron");

const DESKTOP_SCHEME = "inventory-os";
const DEFAULT_DEV_SERVER = "http://localhost:8081";
const DEFAULT_API_PATH = "/api/v1";

protocol.registerSchemesAsPrivileged([
  {
    scheme: DESKTOP_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      allowServiceWorkers: true,
    },
  },
]);

const devServerUrl = readDevServerUrl();
let pendingSyncState = {
  hasPending: false,
  pendingCount: 0,
  failedCount: 0,
  message: "",
};
let allowCloseWithPendingSync = false;

function readDevServerUrl() {
  const arg = process.argv.find((value) => value.startsWith("--dev-server="));
  if (arg) return arg.slice("--dev-server=".length);
  return process.env.INVENTORY_OS_DESKTOP_DEV_SERVER || null;
}

function readRuntimeApiUrl() {
  const arg = process.argv.find((value) => value.startsWith("--api-url="));
  if (arg) return arg.slice("--api-url=".length);
  return process.env.INVENTORY_OS_API_URL || null;
}

function webRootPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "web");
  }

  return path.resolve(__dirname, "..", "..", "mobile", "dist");
}

function preloadPath() {
  return path.join(__dirname, "preload.js");
}

function iconPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "assets", "icon.png");
  }

  return path.resolve(
    __dirname,
    "..",
    "..",
    "mobile",
    "assets",
    "images",
    "icon.png",
  );
}

async function registerAppProtocol() {
  protocol.handle(DESKTOP_SCHEME, async (request) => {
    const root = path.resolve(webRootPath());
    const requestUrl = new URL(request.url);
    let pathname = decodeURIComponent(requestUrl.pathname);

    if (!pathname || pathname === "/") {
      pathname = "/index.html";
    }

    let filePath = path.resolve(path.join(root, `.${pathname}`));

    if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
      return textResponse("Forbidden", 403);
    }

    try {
      const stats = await fs.stat(filePath);
      if (stats.isDirectory()) {
        filePath = path.join(filePath, "index.html");
      }
    } catch {
      filePath = path.join(root, "index.html");
    }

    try {
      const data = await fs.readFile(filePath);
      return new Response(data, {
        status: 200,
        headers: responseHeaders(filePath),
      });
    } catch {
      return textResponse(
        "Inventory OS desktop could not find the web build. Run npm run desktop:build before starting the packaged app.",
        500,
      );
    }
  });
}

function textResponse(body, status) {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      ...crossOriginHeaders(),
    },
  });
}

function responseHeaders(filePath) {
  return {
    "content-type": contentType(filePath),
    "cache-control": app.isPackaged
      ? "public, max-age=31536000, immutable"
      : "no-store",
    ...crossOriginHeaders(),
  };
}

function crossOriginHeaders() {
  return {
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-embedder-policy": "credentialless",
    "access-control-allow-origin": "*",
  };
}

function contentType(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  const types = {
    ".css": "text/css; charset=utf-8",
    ".gif": "image/gif",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/x-icon",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".map": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".ttf": "font/ttf",
    ".wasm": "application/wasm",
    ".webp": "image/webp",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
  };
  return types[extension] || "application/octet-stream";
}

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1360,
    height: 900,
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#F6F8FB",
    show: false,
    title: "Inventory OS",
    icon: iconPath(),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: preloadPath(),
      additionalArguments: [
        app.isPackaged ? "--inventory-os-packaged=1" : "--inventory-os-packaged=0",
      ],
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isAllowedNavigation(url)) return;
    event.preventDefault();
    if (isExternalUrl(url)) void shell.openExternal(url);
  });

  mainWindow.on("close", (event) => {
    if (allowCloseWithPendingSync || !pendingSyncState.hasPending) return;

    event.preventDefault();
    void dialog
      .showMessageBox(mainWindow, {
        type: "warning",
        title: "Unsynced Inventory OS changes",
        message: "Close Inventory OS with unsynced changes?",
        detail:
          pendingSyncState.message ||
          "Only synced data is safely backed up. Pending offline changes can be lost if this device is reset.",
        buttons: ["Stay open", "Close anyway"],
        cancelId: 0,
        defaultId: 0,
        noLink: true,
      })
      .then(({ response }) => {
        if (response === 1) {
          allowCloseWithPendingSync = true;
          mainWindow.close();
        }
      });
  });

  const startUrl = devServerUrl || `${DESKTOP_SCHEME}://app/`;
  void mainWindow.loadURL(startUrl);
}

function isAllowedNavigation(url) {
  if (url.startsWith(`${DESKTOP_SCHEME}://app`)) return true;
  if (!devServerUrl) return false;

  try {
    const target = new URL(url);
    const dev = new URL(devServerUrl);
    return target.origin === dev.origin;
  } catch {
    return false;
  }
}

function isExternalUrl(url) {
  return url.startsWith("http://") || url.startsWith("https://");
}

function buildMenu() {
  return Menu.buildFromTemplate([
    {
      label: "File",
      submenu: [
        {
          label: "Dashboard",
          accelerator: "CommandOrControl+1",
          click: (_, window) => navigate(window, "/dashboard"),
        },
        {
          label: "Inventory",
          accelerator: "CommandOrControl+2",
          click: (_, window) => navigate(window, "/inventory"),
        },
        {
          label: "POS",
          accelerator: "CommandOrControl+3",
          click: (_, window) => navigate(window, "/pos"),
        },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "View",
      submenu: [
        { role: "reload" },
        { role: "forceReload" },
        { role: "toggleDevTools" },
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { role: "togglefullscreen" },
      ],
    },
  ]);
}

function navigate(window, route) {
  if (!window) return;
  const url = devServerUrl
    ? new URL(route, devServerUrl).toString()
    : `${DESKTOP_SCHEME}://app${route}`;
  void window.loadURL(url);
}

function registerDesktopIpc() {
  ipcMain.handle("inventory-os:set-window-title", (event, title) => {
    const window = BrowserWindow.fromWebContents(event.sender);
    const nextTitle =
      typeof title === "string" && title.trim() ? title.trim() : "Inventory OS";
    window?.setTitle(nextTitle);
    return { success: true };
  });

  ipcMain.handle("inventory-os:set-pending-sync-state", async (_, state) => {
    const pendingCount = Number(state?.pendingCount ?? 0);
    const failedCount = Number(state?.failedCount ?? 0);
    pendingSyncState = {
      hasPending: Boolean(state?.hasPending) || pendingCount + failedCount > 0,
      pendingCount: Number.isFinite(pendingCount) ? pendingCount : 0,
      failedCount: Number.isFinite(failedCount) ? failedCount : 0,
      message:
        typeof state?.message === "string" && state.message.trim()
          ? state.message.trim()
          : "",
    };
    return { success: true };
  });

  ipcMain.handle("inventory-os:get-printers", async (event) => {
    const printers = await event.sender.getPrintersAsync();
    return printers.map((printer) => ({
      name: printer.name,
      displayName: printer.displayName,
      isDefault: printer.isDefault,
    }));
  });

  ipcMain.handle("inventory-os:print-receipt", async (_, payload) => {
    const receiptWindow = await createReceiptWindow(payload);
    const deviceName = payload?.settings?.receiptPrinterName?.trim();
    try {
      await printWebContents(receiptWindow.webContents, {
        silent: Boolean(deviceName),
        deviceName: deviceName || undefined,
        printBackground: true,
      });
      return { success: true, message: "Receipt sent to printer." };
    } finally {
      receiptWindow.close();
    }
  });

  ipcMain.handle("inventory-os:save-receipt-pdf", async (_, payload) => {
    const receiptWindow = await createReceiptWindow(payload);
    try {
      const pdf = await receiptWindow.webContents.printToPDF({
        printBackground: true,
        pageSize: {
          width: 80000,
          height: 210000,
        },
        margins: {
          marginType: "none",
        },
      });
      const filePath = await receiptFilePath(payload, ".pdf");
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, pdf);
      shell.showItemInFolder(filePath);
      return { success: true, filePath };
    } finally {
      receiptWindow.close();
    }
  });

  ipcMain.handle("inventory-os:save-receipt-image", async (_, payload) => {
    const receiptWindow = await createReceiptWindow(payload);
    try {
      const image = await receiptWindow.webContents.capturePage();
      const filePath = await receiptFilePath(payload, ".png");
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, image.toPNG());
      shell.showItemInFolder(filePath);
      return { success: true, filePath };
    } finally {
      receiptWindow.close();
    }
  });

  ipcMain.handle("inventory-os:get-api-config", async () => desktopApiConfig());

  ipcMain.handle("inventory-os:check-api-health", async (_, apiBaseUrl) => {
    const normalized = normalizeApiBaseUrl(apiBaseUrl);
    if (!normalized) {
      return {
        ok: false,
        message: "Server unreachable. Check your API URL.",
      };
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      try {
        const response = await fetch(`${normalized}/health`, {
          signal: controller.signal,
        });

        if (!response.ok) {
          return {
            ok: false,
            message: `Server returned HTTP ${response.status}.`,
          };
        }

        const body = await response.json().catch(() => null);
        const healthy =
          body?.status === "ok" && body?.service === "inventory-os-api";
        return {
          ok: healthy,
          message: healthy
            ? "Connected! Server is online."
            : "Server responded, but it is not an Inventory OS API.",
        };
      } finally {
        clearTimeout(timer);
      }
    } catch {
      return {
        ok: false,
        message: "Server unreachable. Check your API URL.",
      };
    }
  });

  ipcMain.handle("inventory-os:set-api-config", async (_, config) => {
    const current = await readDesktopConfig();
    const apiBaseUrl = normalizeApiBaseUrl(config?.apiBaseUrl);
    await writeDesktopConfig({
      ...current,
      apiBaseUrl: apiBaseUrl || "",
      mode: current.mode === "local-only" ? "local-only" : "cloud",
    });
    return desktopApiConfig();
  });

  ipcMain.handle("inventory-os:show-api-config-file", async () => {
    const configPath = await desktopConfigPath();
    await ensureDesktopConfigFile();
    shell.showItemInFolder(configPath);
    return { success: true, configPath };
  });

  ipcMain.handle("inventory-os:save-backup-file", async (_, payload) => {
    const filePath = await backupFilePath(payload);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, String(payload?.contents ?? ""), "utf8");
    shell.showItemInFolder(filePath);
    return { success: true, filePath };
  });

  ipcMain.handle("inventory-os:storage-read", async (_, key) => {
    const store = await readDesktopStore();
    return store[sanitizeStorageKey(key)] ?? null;
  });

  ipcMain.handle("inventory-os:storage-write", async (_, key, value) => {
    const store = await readDesktopStore();
    store[sanitizeStorageKey(key)] = String(value ?? "");
    await writeDesktopStore(store);
    return { success: true };
  });

  ipcMain.handle("inventory-os:storage-clear", async (_, key) => {
    const store = await readDesktopStore();
    delete store[sanitizeStorageKey(key)];
    await writeDesktopStore(store);
    return { success: true };
  });
}

async function desktopConfigPath() {
  return path.join(app.getPath("userData"), "config.json");
}

async function ensureDesktopConfigFile() {
  const configPath = await desktopConfigPath();
  try {
    await fs.access(configPath);
  } catch {
    await fs.mkdir(path.dirname(configPath), { recursive: true });
    await fs.writeFile(
      configPath,
      JSON.stringify(
        {
          apiBaseUrl: "",
          mode: "cloud",
          localOnlyMode: "placeholder-not-implemented",
          notes:
            "Set apiBaseUrl to your Inventory OS backend, for example https://api.example.com/api/v1. See README for development URLs.",
        },
        null,
        2,
      ),
      "utf8",
    );
  }
}

async function readDesktopConfig() {
  await ensureDesktopConfigFile();
  try {
    const data = await fs.readFile(await desktopConfigPath(), "utf8");
    const parsed = JSON.parse(data);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

async function writeDesktopConfig(config) {
  await fs.mkdir(path.dirname(await desktopConfigPath()), { recursive: true });
  await fs.writeFile(
    await desktopConfigPath(),
    JSON.stringify(config, null, 2),
    "utf8",
  );
}

async function desktopApiConfig() {
  const runtimeApiBaseUrl = normalizeApiBaseUrl(readRuntimeApiUrl());
  const config = await readDesktopConfig();
  const fileApiBaseUrl = normalizeApiBaseUrl(config.apiBaseUrl);
  const devApiBaseUrl =
    !app.isPackaged && !runtimeApiBaseUrl && !fileApiBaseUrl
      ? normalizeApiBaseUrl("http://localhost:3000/api/v1")
      : null;
  const apiBaseUrl = runtimeApiBaseUrl || fileApiBaseUrl || devApiBaseUrl || null;

  return {
    apiBaseUrl,
    configPath: await desktopConfigPath(),
    isPackaged: app.isPackaged,
    mode: config.mode === "local-only" ? "local-only" : "cloud",
    source: runtimeApiBaseUrl
      ? "desktop-runtime"
      : fileApiBaseUrl
        ? "desktop-config"
        : devApiBaseUrl
          ? "development-default"
          : "missing",
  };
}

function normalizeApiBaseUrl(value) {
  const trimmed = String(value ?? "").trim().replace(/\/+$/g, "");
  if (!trimmed) return null;
  if (/\/api\/v\d+$/i.test(trimmed)) return trimmed;
  return `${trimmed}${DEFAULT_API_PATH}`;
}

async function desktopStorePath() {
  const directory = path.join(app.getPath("userData"), "storage");
  await fs.mkdir(directory, { recursive: true });
  return path.join(directory, "inventory-os-store.json");
}

async function readDesktopStore() {
  try {
    const data = await fs.readFile(await desktopStorePath(), "utf8");
    const parsed = JSON.parse(data);
    return typeof parsed === "object" && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

async function writeDesktopStore(store) {
  await fs.writeFile(
    await desktopStorePath(),
    JSON.stringify(store, null, 2),
    "utf8",
  );
}

function sanitizeStorageKey(key) {
  return String(key ?? "").replace(/[^a-z0-9:._-]/gi, "").slice(0, 120);
}

async function createReceiptWindow(payload) {
  const receiptWindow = new BrowserWindow({
    width: 420,
    height: 900,
    show: false,
    backgroundColor: "#FFFFFF",
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  await receiptWindow.loadURL(
    `data:text/html;charset=utf-8,${encodeURIComponent(receiptHtml(payload))}`,
  );
  return receiptWindow;
}

function printWebContents(webContents, options) {
  return new Promise((resolve, reject) => {
    webContents.print(options, (success, failureReason) => {
      if (success) {
        resolve();
        return;
      }
      reject(new Error(failureReason || "Receipt printer did not accept the job."));
    });
  });
}

async function receiptFilePath(payload, extension) {
  const settings = payload?.settings ?? {};
  const storeFolder =
    sanitizeFileSegment(settings.storeName) ||
    sanitizeFileSegment(settings.storeId) ||
    "store";
  const folder = path.join(
    app.getPath("documents"),
    "Inventory OS",
    "receipts",
    storeFolder,
  );
  const sale = payload?.sale ?? {};
  const receiptNumber = sanitizeFileSegment(
    sale.receiptNumber || `SALE-${Date.now()}`,
  );
  const date = sanitizeFileSegment(
    new Date(sale.paidAt || Date.now()).toISOString().slice(0, 10),
  );
  return path.join(folder, `${receiptNumber}_${date}${extension}`);
}

async function backupFilePath(payload) {
  const storeFolder =
    sanitizeFileSegment(payload?.storeName) ||
    sanitizeFileSegment(payload?.storeId) ||
    "store";
  const filename = sanitizeBackupFilename(payload?.filename);
  return path.join(
    app.getPath("documents"),
    "Inventory OS",
    "backups",
    storeFolder,
    filename,
  );
}

function receiptHtml(payload) {
  const sale = payload?.sale ?? {};
  const settings = payload?.settings ?? {};
  const currency = settings.currency || "USD";
  const rows = Array.isArray(sale.items)
    ? sale.items
        .map(
          (item) => `
            <tr>
              <td>
                <strong>${escapeHtml(item.productName)}</strong>
                <span>${escapeHtml(item.quantity)} x ${money(item.unitPrice, currency)}</span>
              </td>
              <td>${money(item.lineTotal, currency)}</td>
            </tr>
          `,
        )
        .join("")
    : "";

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(sale.receiptNumber || "Receipt")}</title>
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: #ffffff;
      color: #111827;
      font-family: "Segoe UI", Arial, sans-serif;
      font-size: 12px;
    }
    .receipt {
      width: 72mm;
      margin: 0 auto;
      padding: 10px;
    }
    h1, h2, p { margin: 0; }
    h1 { font-size: 20px; text-align: center; }
    h2 { font-size: 13px; text-align: center; margin-top: 4px; }
    .software { color: #4b5563; font-size: 11px; text-align: center; margin-top: 3px; }
    .meta { color: #4b5563; line-height: 1.5; text-align: center; margin-top: 8px; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    tr { border-top: 1px dashed #d1d5db; }
    td { padding: 8px 0; vertical-align: top; }
    td:last-child { text-align: right; white-space: nowrap; font-weight: 700; }
    td span { display: block; color: #4b5563; margin-top: 2px; }
    .totals { border-top: 1px solid #111827; margin-top: 10px; padding-top: 8px; }
    .line { display: flex; justify-content: space-between; margin-top: 5px; }
    .total { font-size: 16px; font-weight: 800; }
    .footer { margin-top: 14px; text-align: center; color: #374151; line-height: 1.5; }
    @media print { body { background: #ffffff; } }
  </style>
</head>
<body>
  <main class="receipt">
    <h1>${escapeHtml(settings.storeName || "Inventory OS")}</h1>
    <h2>${escapeHtml(settings.receiptTitle || "Sales Receipt")}</h2>
    <p class="software">${escapeHtml(settings.appDisplayName || "Inventory OS")}</p>
    <div class="meta">
      <p>Receipt #${escapeHtml(sale.receiptNumber || "")}</p>
      <p>${escapeHtml(formatDateTime(sale.paidAt))}</p>
      <p>Cashier: ${escapeHtml(sale.cashier?.name || "Current register")}</p>
      ${sale.customer?.name ? `<p>Customer: ${escapeHtml(sale.customer.name)}</p>` : ""}
    </div>
    <table><tbody>${rows}</tbody></table>
    <section class="totals">
      <div class="line"><span>Subtotal</span><strong>${money(sale.subtotal, currency)}</strong></div>
      <div class="line"><span>Discount</span><strong>${money(sale.discountTotal, currency)}</strong></div>
      <div class="line"><span>Tax</span><strong>${money(sale.taxTotal, currency)}</strong></div>
      <div class="line total"><span>Total</span><strong>${money(sale.total, currency)}</strong></div>
    </section>
    <p class="footer">${escapeHtml(settings.receiptFooterText || "Thank you for shopping with us.")}</p>
  </main>
</body>
</html>`;
}

function money(value, currency) {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(amount) ? amount : 0);
}

function formatDateTime(value) {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function sanitizeFileSegment(value) {
  return String(value)
    .trim()
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

function sanitizeBackupFilename(value) {
  const fallback = `inventory-os-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const sanitized = String(value || fallback)
    .trim()
    .replace(/[^a-z0-9._-]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 160);
  return /\.(csv|json)$/i.test(sanitized) ? sanitized : `${sanitized}.json`;
}

app.whenReady().then(async () => {
  await registerAppProtocol();
  registerDesktopIpc();
  Menu.setApplicationMenu(buildMenu());
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
