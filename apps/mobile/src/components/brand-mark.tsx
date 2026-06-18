import { StyleSheet, Text, View } from "react-native";

import { useTheme } from "../providers/theme-provider";
import { Icon } from "./ui/icon";

export function BrandMark({
  compact = false,
  inverted = false,
  label = "Inventory OS",
}: {
  compact?: boolean;
  inverted?: boolean;
  label?: string;
}) {
  const { colors } = useTheme();
  const styles = createStyles(colors);
  const textColor = inverted ? colors.white : colors.text;

  return (
    <View style={styles.row}>
      <View style={styles.icon}>
        <Icon name="cube" size={compact ? 20 : 28} color={colors.white} />
      </View>
      {compact ? null : (
        <Text style={[styles.text, { color: textColor }]}>{label}</Text>
      )}
    </View>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: colors.blue600,
    alignItems: "center",
    justifyContent: "center",
  },
  text: {
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.4,
  },
  });
}
