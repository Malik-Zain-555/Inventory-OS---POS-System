import { PropsWithChildren } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  ViewStyle,
} from "react-native";

import { useTheme } from "../../providers/theme-provider";
import { Icon } from "./icon";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

export function Button({
  children,
  onPress,
  loading = false,
  disabled = false,
  icon,
  variant = "primary",
  style,
}: PropsWithChildren<{
  onPress?: () => void;
  loading?: boolean;
  disabled?: boolean;
  icon?: React.ComponentProps<typeof Icon>["name"];
  variant?: ButtonVariant;
  style?: StyleProp<ViewStyle>;
}>) {
  const { colors, radius } = useTheme();
  const palette = {
    primary: {
      background: colors.blue600,
      border: colors.blue600,
      text: colors.white,
    },
    secondary: {
      background: colors.surface,
      border: colors.borderStrong,
      text: colors.text,
    },
    ghost: {
      background: "transparent",
      border: "transparent",
      text: colors.blue600,
    },
    danger: {
      background: colors.red600,
      border: colors.red600,
      text: colors.white,
    },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: palette.background,
          borderColor: palette.border,
          borderRadius: radius.md,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={palette.text} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={18} color={palette.text} /> : null}
          <Text style={[styles.text, { color: palette.text }]}>{children}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    borderWidth: 1,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  text: {
    fontSize: 14,
    fontWeight: "700",
  },
});
