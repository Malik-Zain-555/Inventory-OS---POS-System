import type { AppSettings, AppSettingsPayload } from "../../types/api";
import { isOnline } from "../connectivity";
import { ApiError, remoteApi } from "../remote-api";
import { getSession } from "../session-store";
import { setActiveCurrency } from "../../utils/format";
import {
  getReferenceCache,
  initializeOfflineDatabase,
  setReferenceCache,
} from "./database";

const SETTINGS_CACHE_KEY = "settings";

function storeId(): string {
  const id = getSession()?.user.storeId;
  if (!id) {
    throw new ApiError("Sign in to access settings.", 401, "AUTH_REQUIRED");
  }
  return id;
}

async function prepare(): Promise<string> {
  await initializeOfflineDatabase();
  return storeId();
}

async function settings(): Promise<AppSettings> {
  const currentStoreId = await prepare();

  if (isOnline()) {
    try {
      const remote = await remoteApi.settings();
      await setReferenceCache(currentStoreId, SETTINGS_CACHE_KEY, remote);
      setActiveCurrency(remote.currency);
      return remote;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 0) throw error;
    }
  }

  const cached = await getReferenceCache<AppSettings>(
    currentStoreId,
    SETTINGS_CACHE_KEY,
  );
  if (cached) {
    setActiveCurrency(cached.currency);
    return cached;
  }

  const defaults = defaultSettings(currentStoreId);
  setActiveCurrency(defaults.currency);
  return defaults;
}

function defaultSettings(currentStoreId: string): AppSettings {
  const session = getSession();

  return {
    storeId: currentStoreId,
    storeName: session?.user.store?.name ?? "Store workspace",
    businessType: session?.user.store?.businessType ?? null,
    appDisplayName: "Inventory OS",
    currency: "USD",
    expiryAlertDays: 30,
    receiptTitle: "Sales Receipt",
    receiptFooterText: "Thank you for shopping with us.",
    autoPrintReceipt: false,
    autoSaveReceiptPdf: false,
    receiptPrinterName: null,
    themeMode: "SYSTEM",
    updatedAt: null,
  };
}

async function updateSettings(
  payload: AppSettingsPayload,
): Promise<AppSettings> {
  const currentStoreId = await prepare();

  if (!isOnline()) {
    throw new ApiError(
      "Settings updates need an internet connection so every register uses the same store rules.",
      0,
      "OFFLINE_SETTINGS_UPDATE_UNAVAILABLE",
    );
  }

  const remote = await remoteApi.updateSettings(payload);
  await setReferenceCache(currentStoreId, SETTINGS_CACHE_KEY, remote);
  setActiveCurrency(remote.currency);
  return remote;
}

async function exportBackup(): Promise<string> {
  await prepare();

  if (!isOnline()) {
    throw new ApiError(
      "Backup export needs an internet connection to include the full server record.",
      0,
      "OFFLINE_BACKUP_UNAVAILABLE",
    );
  }

  return remoteApi.exportSettingsBackup();
}

export const settingsRepository = {
  settings,
  updateSettings,
  exportBackup,
};
