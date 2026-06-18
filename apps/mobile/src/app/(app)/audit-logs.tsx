import { Redirect } from "expo-router";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { PageHeader } from "../../components/page-header";
import { Panel } from "../../components/panel";
import { ErrorState, LoadingState } from "../../components/ui/screen-state";
import { StatusTag } from "../../components/ui/status-tag";
import { useAsyncData } from "../../hooks/use-async-data";
import { api } from "../../lib/api";
import { useAuth } from "../../providers/auth-provider";
import { useTheme } from "../../providers/theme-provider";
import { formatDate } from "../../utils/format";

export default function AuditLogsScreen() {
  const { session } = useAuth();
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);
  const state = useAsyncData(() => api.auditLogs(100), []);

  if (!session?.user.permissions.includes("audit.view")) {
    return <Redirect href="/dashboard" />;
  }

  if (state.loading && !state.data) return <LoadingState label="Loading audit log..." />;
  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={state.reload} />}
    >
      <PageHeader
        title="Audit log"
        subtitle="Sensitive actions across auth, staff, devices, products, sales, settings, and exports."
      />
      <Panel title="Recent activity">
        {(state.data ?? []).map((log) => (
          <View key={log.id} style={styles.row}>
            <View style={styles.copy}>
              <Text style={styles.title}>{log.action}</Text>
              <Text style={styles.meta}>
                {log.user?.name ?? "System"} | {log.entityType}
                {log.entityId ? ` ${log.entityId.slice(0, 8)}` : ""} | {formatDate(log.createdAt)}
              </Text>
            </View>
            <StatusTag tone="neutral">{log.user?.role ?? "SYSTEM"}</StatusTag>
          </View>
        ))}
      </Panel>
    </ScrollView>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.canvas },
    content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: 56 },
    row: { padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
    copy: { flex: 1, gap: 4 },
    title: { color: colors.text, fontSize: 14, fontWeight: "900" },
    meta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  });
}
