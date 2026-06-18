"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("inventoryOsDesktop", {
  isDesktop: true,
  isPackaged: process.argv.includes("--inventory-os-packaged=1"),
  platform: process.platform,
  versions: {
    chrome: process.versions.chrome,
    electron: process.versions.electron,
    node: process.versions.node,
  },
  setWindowTitle(title) {
    void ipcRenderer.invoke("inventory-os:set-window-title", title);
  },
  setPendingSyncState(state) {
    void ipcRenderer.invoke("inventory-os:set-pending-sync-state", state);
  },
  getPrinters() {
    return ipcRenderer.invoke("inventory-os:get-printers");
  },
  printReceipt(payload) {
    return ipcRenderer.invoke("inventory-os:print-receipt", payload);
  },
  saveReceiptPdf(payload) {
    return ipcRenderer.invoke("inventory-os:save-receipt-pdf", payload);
  },
  saveReceiptImage(payload) {
    return ipcRenderer.invoke("inventory-os:save-receipt-image", payload);
  },
  getApiConfig() {
    return ipcRenderer.invoke("inventory-os:get-api-config");
  },
  checkApiHealth(apiBaseUrl) {
    return ipcRenderer.invoke("inventory-os:check-api-health", apiBaseUrl);
  },
  setApiConfig(config) {
    return ipcRenderer.invoke("inventory-os:set-api-config", config);
  },
  showApiConfigFile() {
    return ipcRenderer.invoke("inventory-os:show-api-config-file");
  },
  saveBackupFile(payload) {
    return ipcRenderer.invoke("inventory-os:save-backup-file", payload);
  },
  readStoredValue(key) {
    return ipcRenderer.invoke("inventory-os:storage-read", key);
  },
  writeStoredValue(key, value) {
    return ipcRenderer.invoke("inventory-os:storage-write", key, value);
  },
  clearStoredValue(key) {
    return ipcRenderer.invoke("inventory-os:storage-clear", key);
  },
});
