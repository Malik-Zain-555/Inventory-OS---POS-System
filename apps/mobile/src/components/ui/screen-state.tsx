import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../../providers/theme-provider";
import { Button } from "./button";
import { Icon } from "./icon";

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);

  return (
    <View style={styles.state}>
      <ActivityIndicator color={colors.blue600} size="large" />
      <Text style={styles.message}>{label}</Text>
    </View>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry(): void;
}) {
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);

  return (
    <View style={styles.state}>
      <Icon name="alert-circle-outline" size={34} color={colors.red600} />
      <Text style={styles.title}>Something went wrong</Text>
      <Text style={styles.message}>{message}</Text>
      <Button variant="secondary" onPress={onRetry}>
        Try again
      </Button>
    </View>
  );
}

export function EmptyState({
  title,
  message,
  actionLabel,
  onAction,
}: {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);

  return (
    <View style={styles.state}>
      <Icon name="cube-outline" size={38} color={colors.blue600} />
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {actionLabel && onAction ? (
        <Button onPress={onAction}>{actionLabel}</Button>
      ) : null}
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  state: {
    minHeight: 260,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    padding: spacing.xl,
  },
  title: {
    color: colors.text,
    fontSize: 19,
    fontWeight: "800",
    textAlign: "center",
  },
  message: {
    maxWidth: 420,
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: "center",
  },
  });
}
