export const lightColors = {
  navy950: "#071426",
  navy900: "#0B1B31",
  navy800: "#132945",
  blue600: "#2563EB",
  blue700: "#1D4ED8",
  blue50: "#EFF6FF",
  white: "#FFFFFF",
  canvas: "#F4F7FB",
  surface: "#FFFFFF",
  text: "#111827",
  textMuted: "#667085",
  border: "#DCE3EC",
  borderStrong: "#C9D3E0",
  green600: "#059669",
  green100: "#DDF8EC",
  amber600: "#D97706",
  amber100: "#FEF1CB",
  red600: "#DC2626",
  red100: "#FEE2E2",
} as const;

export type ColorPalette = Record<keyof typeof lightColors, string>;

export const darkColors: ColorPalette = {
  navy950: "#020617",
  navy900: "#071426",
  navy800: "#132945",
  blue600: "#60A5FA",
  blue700: "#93C5FD",
  blue50: "#0B2A4A",
  white: "#FFFFFF",
  canvas: "#07111F",
  surface: "#0D1B2E",
  text: "#F8FAFC",
  textMuted: "#AAB8CB",
  border: "#22324A",
  borderStrong: "#33445F",
  green600: "#34D399",
  green100: "#0D3B2E",
  amber600: "#FBBF24",
  amber100: "#442D0B",
  red600: "#F87171",
  red100: "#451A1A",
};

export const colors: ColorPalette = lightColors;

export const themePalettes = {
  light: colors,
  dark: darkColors,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const shadow = {
  boxShadow: "0 10px 30px rgba(15, 23, 42, 0.08)",
} as const;
