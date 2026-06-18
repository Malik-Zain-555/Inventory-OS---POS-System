import { Pressable, StyleSheet, Text, View } from "react-native";

import { useSync } from "../providers/sync-provider";
import { useTheme } from "../providers/theme-provider";
import { formatDateTime } from "../utils/format";
import { Icon } from "./ui/icon";

export function SyncIndicator() {
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(radius, spacing);
  const {
    online,
    syncing,
    pendingCount,
    conflictCount,
    initialized,
    lastSyncedAt,
    syncNow,
  } = useSync();

  const state = conflictCount
    ? {
        label: `Sync failed · ${conflictCount}`,
        icon: "alert-circle-outline" as const,
        background: colors.red100,
        foreground: colors.red600,
      }
    : syncing
      ? {
          label: "Syncing",
          icon: "sync-outline" as const,
          background: colors.blue50,
          foreground: colors.blue600,
        }
      : !online
        ? {
            label: pendingCount ? `Offline · ${pendingCount} pending` : "Offline",
            icon: "cloud-offline-outline" as const,
            background: colors.amber100,
            foreground: colors.amber600,
          }
        : pendingCount
          ? {
              label: `Pending sync · ${pendingCount}`,
              icon: "time-outline" as const,
              background: colors.amber100,
              foreground: colors.amber600,
            }
          : {
              label: "Synced",
              icon: "cloud-done-outline" as const,
              background: colors.green100,
              foreground: colors.green600,
            };

  if (!initialized) return <View style={styles.placeholder} />;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${state.label}. Last synced ${formatDateTime(lastSyncedAt)}. Tap to sync now.`}
      onPress={() => void syncNow()}
      style={({ pressed }) => [
        styles.chip,
        { backgroundColor: state.background },
        pressed ? styles.pressed : null,
      ]}
    >
      <Icon name={state.icon} size={15} color={state.foreground} />
      <Text style={[styles.label, { color: state.foreground }]}>
        {state.label}
      </Text>
    </Pressable>
  );
}

function createStyles(
  radius: ReturnType<typeof useTheme>["radius"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  chip: {
    minHeight: 32,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  label: { fontSize: 11, fontWeight: "800" },
  placeholder: { width: 80, height: 32 },
  pressed: { opacity: 0.7 },
  });
}
