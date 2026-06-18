import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { api } from "../lib/api";
import { desktopBridge } from "../lib/desktop";
import type { AppSettings, AppSettingsPayload } from "../types/api";
import { useAuth } from "./auth-provider";
import { useSync } from "./sync-provider";
import { useTheme } from "./theme-provider";

type SettingsContextValue = {
  settings: AppSettings | null;
  loading: boolean;
  error: Error | null;
  reload(): Promise<AppSettings | null>;
  updateSettings(payload: AppSettingsPayload): Promise<AppSettings>;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: PropsWithChildren) {
  const { session, loading: authLoading } = useAuth();
  const { initialized, revision } = useSync();
  const { setThemeMode } = useTheme();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  const applySettings = useCallback(
    async (nextSettings: AppSettings | null) => {
      setSettings(nextSettings);
      if (!nextSettings) return;
      await setThemeMode(nextSettings.themeMode);
      desktopBridge()?.setWindowTitle(
        nextSettings.appDisplayName || "Inventory OS",
      );
    },
    [setThemeMode],
  );

  const reload = useCallback(async () => {
    if (authLoading || !initialized || !session) {
      await applySettings(null);
      return null;
    }

    setLoading(true);
    setError(null);
    try {
      const nextSettings = await api.settings();
      await applySettings(nextSettings);
      return nextSettings;
    } catch (caught) {
      const nextError =
        caught instanceof Error
          ? caught
          : new Error("Settings could not be loaded.");
      setError(nextError);
      return null;
    } finally {
      setLoading(false);
    }
  }, [applySettings, authLoading, initialized, session]);

  const updateSettings = useCallback(
    async (payload: AppSettingsPayload) => {
      const nextSettings = await api.updateSettings(payload);
      await applySettings(nextSettings);
      return nextSettings;
    },
    [applySettings],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Hydrates settings from the API/offline cache after auth-scoped sync initialization.
    void reload();
  }, [reload, revision]);

  const value = useMemo(
    () => ({
      settings,
      loading,
      error,
      reload,
      updateSettings,
    }),
    [error, loading, reload, settings, updateSettings],
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useAppSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) {
    throw new Error("useAppSettings must be used inside SettingsProvider");
  }
  return value;
}
