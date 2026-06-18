import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { desktopBridge } from "./desktop";

const SESSION_KEY = "inventory-os-session-v1";

function webStorageAvailable(): boolean {
  return (
    Platform.OS === "web" &&
    typeof window !== "undefined" &&
    Boolean(window.localStorage)
  );
}

export async function readStoredValue(key: string): Promise<string | null> {
  const desktop = desktopBridge();
  if (desktop) {
    return desktop.readStoredValue(key);
  }

  if (webStorageAvailable()) {
    return window.localStorage.getItem(key);
  }

  return SecureStore.getItemAsync(key);
}

export async function writeStoredValue(key: string, value: string): Promise<void> {
  const desktop = desktopBridge();
  if (desktop) {
    await desktop.writeStoredValue(key, value);
    return;
  }

  if (webStorageAvailable()) {
    window.localStorage.setItem(key, value);
    return;
  }

  await SecureStore.setItemAsync(key, value);
}

export async function clearStoredValue(key: string): Promise<void> {
  const desktop = desktopBridge();
  if (desktop) {
    await desktop.clearStoredValue(key);
    return;
  }

  if (webStorageAvailable()) {
    window.localStorage.removeItem(key);
    return;
  }

  await SecureStore.deleteItemAsync(key);
}

export async function readStoredSession(): Promise<string | null> {
  return readStoredValue(SESSION_KEY);
}

export async function writeStoredSession(value: string): Promise<void> {
  await writeStoredValue(SESSION_KEY, value);
}

export async function clearStoredSession(): Promise<void> {
  await clearStoredValue(SESSION_KEY);
}
