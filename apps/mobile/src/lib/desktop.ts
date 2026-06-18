import { Platform } from "react-native";

import type { AppSettings, Sale } from "../types/api";

export type ReceiptExportResult = {
  success: boolean;
  filePath?: string;
  message?: string;
};

export type DesktopReceiptPayload = {
  sale: Sale;
  settings: AppSettings | null;
};

export type DesktopApiConfig = {
  apiBaseUrl: string | null;
  configPath: string;
  isPackaged: boolean;
  mode: "cloud" | "local-only";
  source: "desktop-config" | "desktop-runtime" | "development-default" | "missing";
};

type InventoryOsDesktopBridge = {
  isDesktop: true;
  isPackaged: boolean;
  platform: string;
  versions: {
    chrome: string;
    electron: string;
    node: string;
  };
  setWindowTitle(title: string): void;
  setPendingSyncState(state: {
    hasPending: boolean;
    pendingCount: number;
    failedCount: number;
    message?: string;
  }): void;
  getPrinters(): Promise<{ name: string; displayName?: string; isDefault?: boolean }[]>;
  printReceipt(payload: DesktopReceiptPayload): Promise<ReceiptExportResult>;
  saveReceiptPdf(payload: DesktopReceiptPayload): Promise<ReceiptExportResult>;
  saveReceiptImage(payload: DesktopReceiptPayload): Promise<ReceiptExportResult>;
  getApiConfig(): Promise<DesktopApiConfig>;
  checkApiHealth(apiBaseUrl: string | null): Promise<{
    ok: boolean;
    message: string;
  }>;
  setApiConfig(config: { apiBaseUrl: string | null }): Promise<DesktopApiConfig>;
  showApiConfigFile(): Promise<{ success: boolean; configPath: string }>;
  saveBackupFile(payload: {
    filename: string;
    contents: string;
    storeName?: string | null;
  }): Promise<ReceiptExportResult>;
  readStoredValue(key: string): Promise<string | null>;
  writeStoredValue(key: string, value: string): Promise<{ success: true }>;
  clearStoredValue(key: string): Promise<{ success: true }>;
};

declare global {
  interface Window {
    inventoryOsDesktop?: InventoryOsDesktopBridge;
  }
}

export function desktopBridge(): InventoryOsDesktopBridge | null {
  if (Platform.OS !== "web" || typeof window === "undefined") {
    return null;
  }

  return window.inventoryOsDesktop ?? null;
}

export function isDesktopApp(): boolean {
  return Boolean(desktopBridge()?.isDesktop);
}
