import { forwardRef, useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from "react-native";

import { useTheme } from "../../providers/theme-provider";
import { Icon } from "./icon";

export const Field = forwardRef<TextInput, TextInputProps & {
  label: string;
  error?: string;
  icon?: React.ComponentProps<typeof Icon>["name"];
}>(({ label, error, icon, style, ...props }, ref) => {
  const [focused, setFocused] = useState(false);
  const { colors, radius } = useTheme();
  const styles = createStyles(colors, radius);

  return (
    <View style={styles.wrapper}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.inputShell,
          focused && styles.focused,
          error ? styles.invalid : null,
        ]}
      >
        {icon ? <Icon name={icon} size={18} color={colors.textMuted} /> : null}
        <TextInput
          ref={ref}
          placeholderTextColor={colors.textMuted}
          {...props}
          style={[styles.input, style]}
          onFocus={(event) => {
            setFocused(true);
            props.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            props.onBlur?.(event);
          }}
        />
      </View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
});

Field.displayName = "Field";

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
) {
  return StyleSheet.create({
  wrapper: {
    gap: 7,
  },
  label: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  inputShell: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 13,
  },
  focused: {
    borderColor: colors.blue600,
    boxShadow: "0 0 0 3px rgba(37, 99, 235, 0.12)",
  },
  invalid: {
    borderColor: colors.red600,
  },
  input: {
    flex: 1,
    minHeight: 44,
    color: colors.text,
    fontSize: 15,
  },
  error: {
    color: colors.red600,
    fontSize: 12,
  },
  });
}
