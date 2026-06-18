import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "../../providers/theme-provider";

export function StatusTag({
  tone,
  children,
}: {
  tone: "success" | "warning" | "danger" | "neutral";
  children: string;
}) {
  const { colors, radius } = useTheme();
  const styles = createStyles(radius);
  const palette = {
    success: { background: colors.green100, text: colors.green600 },
    warning: { background: colors.amber100, text: colors.amber600 },
    danger: { background: colors.red100, text: colors.red600 },
    neutral: { background: colors.canvas, text: colors.textMuted },
  }[tone];

  return (
    <View style={[styles.tag, { backgroundColor: palette.background }]}>
      <Text style={[styles.text, { color: palette.text }]}>{children}</Text>
    </View>
  );
}

function createStyles(radius: ReturnType<typeof useTheme>["radius"]) {
  return StyleSheet.create({
  tag: {
    alignSelf: "flex-start",
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  text: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: "800",
  },
  });
}
