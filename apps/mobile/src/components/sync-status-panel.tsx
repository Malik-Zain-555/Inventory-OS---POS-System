import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useSync } from "../providers/sync-provider";
import { useTheme } from "../providers/theme-provider";
import { UNSYNCED_DATA_WARNING } from "../lib/sync-safety";
import { formatDateTime } from "../utils/format";
import { Panel } from "./panel";
import { Button } from "./ui/button";
import { StatusTag } from "./ui/status-tag";

export function SyncStatusPanel() {
  const {
    online,
    syncing,
    pendingCount,
    conflictCount,
    lastSyncedAt,
    lastError,
    failedItems,
    syncNow,
    retryFailedSync,
  } = useSync();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const [actionMessage, setActionMessage] = useState("");
  const [working, setWorking] = useState(false);
  const hasUnsafeChanges = pendingCount > 0 || conflictCount > 0;
  const status = conflictCount
    ? { label: "Sync failed", tone: "danger" as const }
    : syncing
      ? { label: "Pending sync", tone: "warning" as const }
      : !online
        ? { label: "Offline", tone: "warning" as const }
        : pendingCount
          ? { label: "Pending sync", tone: "warning" as const }
          : { label: "Synced", tone: "success" as const };

  async function runSync() {
    setActionMessage("");
    setWorking(true);
    try {
      await syncNow();
      setActionMessage("Sync completed and the latest cloud data was downloaded.");
    } catch (error) {
      setActionMessage(
        error instanceof Error
          ? error.message
          : "Sync failed. Check the server connection and try again.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function retryFailed() {
    setActionMessage("");
    setWorking(true);
    try {
      await retryFailedSync();
      setActionMessage("Failed items were queued for retry.");
    } catch (error) {
      setActionMessage(
        error instanceof Error
          ? error.message
          : "Retry failed. Check the server connection and try again.",
      );
    } finally {
      setWorking(false);
    }
  }

  return (
    <Panel
      title="Sync and backup safety"
      subtitle="PostgreSQL is the source of truth; this device keeps an offline cache."
      action={<StatusTag tone={status.tone}>{status.label}</StatusTag>}
    >
      <View style={styles.body}>
        <View style={styles.grid}>
          <InfoLine label="Status" value={status.label} />
          <InfoLine label="Pending sync" value={String(pendingCount)} />
          <InfoLine label="Sync failed" value={String(conflictCount)} />
          <InfoLine label="Last synced" value={formatDateTime(lastSyncedAt)} />
        </View>

        {hasUnsafeChanges ? (
          <View style={styles.warningBox}>
            <Text style={styles.warningTitle}>Pending data is not backed up yet</Text>
            <Text style={styles.warningCopy}>
              {UNSYNCED_DATA_WARNING}
            </Text>
          </View>
        ) : (
          <Text style={styles.safeCopy}>
            Synced store data can be restored from the cloud after login on a
            fresh install.
          </Text>
        )}

        {lastError ? <Text style={styles.errorText}>Last issue: {lastError}</Text> : null}

        {failedItems.length ? (
          <View style={styles.failedList}>
            {failedItems.slice(0, 5).map((item) => (
              <View key={item.id} style={styles.failedItem}>
                <Text style={styles.failedTitle}>
                  {item.entityType.toLowerCase()} {item.operation.toLowerCase()}
                </Text>
                <Text style={styles.failedMeta}>
                  {item.lastError ?? "The item could not be synced."}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.actions}>
          <Button icon="sync-outline" loading={working && !conflictCount} onPress={() => void runSync()}>
            Sync Now
          </Button>
          {conflictCount ? (
            <Button
              icon="refresh-outline"
              variant="secondary"
              loading={working}
              onPress={() => void retryFailed()}
            >
              Retry failed
            </Button>
          ) : null}
        </View>
        {actionMessage ? <Text style={styles.message}>{actionMessage}</Text> : null}
      </View>
    </Panel>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  return (
    <View style={styles.infoLine}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
    body: { padding: spacing.lg, gap: spacing.md },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    infoLine: {
      minWidth: 150,
      flex: 1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.canvas,
      padding: spacing.md,
      gap: 4,
    },
    infoLabel: { color: colors.textMuted, fontSize: 11, fontWeight: "800" },
    infoValue: { color: colors.text, fontSize: 14, fontWeight: "900" },
    safeCopy: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
    warningBox: {
      borderRadius: radius.md,
      backgroundColor: colors.amber100,
      padding: spacing.md,
      gap: 4,
    },
    warningTitle: { color: colors.amber600, fontSize: 13, fontWeight: "900" },
    warningCopy: { color: colors.amber600, fontSize: 12, lineHeight: 18 },
    errorText: { color: colors.red600, fontSize: 12, lineHeight: 18 },
    failedList: { gap: spacing.sm },
    failedItem: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: spacing.md,
      gap: 4,
    },
    failedTitle: { color: colors.text, fontSize: 12, fontWeight: "900" },
    failedMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    message: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  });
}
