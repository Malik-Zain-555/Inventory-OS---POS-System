import * as SystemUI from "expo-system-ui";
import { StatusBar } from "expo-status-bar";
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useColorScheme } from "react-native";

import { clearStoredValue, readStoredValue, writeStoredValue } from "../lib/storage";
import {
  type ColorPalette,
  spacing,
  radius,
  shadow,
  themePalettes,
} from "../theme/tokens";
import type { ThemeMode } from "../types/api";

const THEME_KEY = "inventory-os-theme-mode-v1";

type ThemeContextValue = {
  mode: ThemeMode;
  isDark: boolean;
  colors: ColorPalette;
  spacing: typeof spacing;
  radius: typeof radius;
  shadow: typeof shadow;
  setThemeMode(mode: ThemeMode): Promise<void>;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: PropsWithChildren) {
  const systemScheme = useColorScheme();
  const [mode, setMode] = useState<ThemeMode>("SYSTEM");
  const isDark = mode === "DARK" || (mode === "SYSTEM" && systemScheme === "dark");
  const colors = isDark ? themePalettes.dark : themePalettes.light;

  useEffect(() => {
    let cancelled = false;
    void readStoredValue(THEME_KEY).then((stored) => {
      if (cancelled) return;
      if (stored === "LIGHT" || stored === "DARK" || stored === "SYSTEM") {
        setMode(stored);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.canvas).catch(() => undefined);
  }, [colors.canvas]);

  const setThemeMode = useCallback(async (nextMode: ThemeMode) => {
    setMode(nextMode);
    if (nextMode === "SYSTEM") {
      await clearStoredValue(THEME_KEY);
      return;
    }
    await writeStoredValue(THEME_KEY, nextMode);
  }, []);

  const value = useMemo(
    () => ({
      mode,
      isDark,
      colors,
      spacing,
      radius,
      shadow,
      setThemeMode,
    }),
    [colors, isDark, mode, setThemeMode],
  );

  return (
    <ThemeContext.Provider value={value}>
      <StatusBar style={isDark ? "light" : "dark"} />
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) {
    throw new Error("useTheme must be used inside ThemeProvider");
  }
  return value;
}
