import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "../providers/theme-provider";
import { Icon } from "./ui/icon";

type IconName = Parameters<typeof Icon>[0]["name"];

export function MetricCard({
  label,
  value,
  helper,
  icon,
  tone = "blue",
}: {
  label: string;
  value: string;
  helper: string;
  icon: IconName;
  tone?: "blue" | "green" | "amber" | "red";
}) {
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const palette = {
    blue: { background: colors.blue50, icon: colors.blue600 },
    green: { background: colors.green100, icon: colors.green600 },
    amber: { background: colors.amber100, icon: colors.amber600 },
    red: { background: colors.red100, icon: colors.red600 },
  }[tone];

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <View style={[styles.icon, { backgroundColor: palette.background }]}>
          <Icon name={icon} size={21} color={palette.icon} />
        </View>
        <Text style={styles.label}>{label}</Text>
      </View>
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.helper}>{helper}</Text>
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  card: {
    flex: 1,
    minWidth: 180,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: "700",
  },
  value: {
    color: colors.text,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "900",
    letterSpacing: -0.8,
  },
  helper: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  });
}
