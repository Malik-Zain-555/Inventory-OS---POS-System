import { Redirect } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { PageHeader } from "../../components/page-header";
import { Panel } from "../../components/panel";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { SelectField } from "../../components/ui/select-field";
import { StatusTag } from "../../components/ui/status-tag";
import { ErrorState, LoadingState } from "../../components/ui/screen-state";
import { useAsyncData } from "../../hooks/use-async-data";
import { ApiError, api } from "../../lib/api";
import { useAuth } from "../../providers/auth-provider";
import { useTheme } from "../../providers/theme-provider";
import type { Role, StaffRequest } from "../../types/api";

const roleOptions: { label: string; value: Role }[] = [
  { label: "Cashier", value: "CASHIER" },
  { label: "Manager", value: "MANAGER" },
  { label: "Admin", value: "ADMIN" },
];

export default function StaffRequestsScreen() {
  const { session } = useAuth();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const [selected, setSelected] = useState<StaffRequest | null>(null);
  const [role, setRole] = useState<Role>("CASHIER");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const state = useAsyncData(() => api.staffRequests("PENDING"), [revision]);

  if (!session?.user.permissions.includes("users.manage")) {
    return <Redirect href="/dashboard" />;
  }

  if (state.loading && !state.data) return <LoadingState label="Loading staff requests..." />;
  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  async function approve() {
    if (!selected) return;
    setMessage("");
    try {
      const result = await api.approveStaffRequest(selected.id, {
        role,
        temporaryPassword: temporaryPassword.trim() || undefined,
      });
      setMessage(`Approved ${result.user.name}. Temporary password: ${result.temporaryPassword}`);
      setSelected(null);
      setTemporaryPassword("");
      setRevision((value) => value + 1);
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : "Approval failed.");
    }
  }

  async function reject(requestId: string) {
    setMessage("");
    try {
      await api.rejectStaffRequest(requestId);
      setRevision((value) => value + 1);
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : "Reject failed.");
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={state.reload} />}
    >
      <PageHeader
        title="Staff requests"
        subtitle="Approve join-code and QR invite requests before any store data is exposed."
      />
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <View style={styles.columns}>
        <Panel title="Pending requests" subtitle={`${state.data?.length ?? 0} waiting`}>
          {(state.data ?? []).length === 0 ? (
            <Text style={styles.empty}>No pending requests.</Text>
          ) : (
            (state.data ?? []).map((request) => (
              <View key={request.id} style={styles.row}>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>{request.name}</Text>
                  <Text style={styles.rowMeta}>{request.email ?? request.phone ?? "No contact"}</Text>
                  <Text style={styles.rowMeta}>Requested {request.requestedRole}</Text>
                </View>
                <View style={styles.actions}>
                  <StatusTag tone="warning">{request.status}</StatusTag>
                  <Button
                    variant="secondary"
                    onPress={() => {
                      setSelected(request);
                      setRole(request.requestedRole);
                    }}
                  >
                    Review
                  </Button>
                  <Button variant="danger" onPress={() => void reject(request.id)}>
                    Reject
                  </Button>
                </View>
              </View>
            ))
          )}
        </Panel>
        <Panel title="Approve selected" subtitle="Create a staff account after review.">
          <View style={styles.form}>
            <Text style={styles.rowTitle}>{selected?.name ?? "No request selected"}</Text>
            <SelectField
              label="Role"
              placeholder="Role"
              value={role}
              options={roleOptions}
              onChange={(value) => setRole(value as Role)}
            />
            <Field
              label="Temporary password optional"
              placeholder="Auto-generate if empty"
              value={temporaryPassword}
              onChangeText={setTemporaryPassword}
            />
            <Button disabled={!selected} onPress={() => void approve()}>
              Approve request
            </Button>
          </View>
        </Panel>
      </View>
    </ScrollView>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.canvas },
    content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: 56 },
    columns: { flexDirection: "row", flexWrap: "wrap", gap: spacing.lg },
    row: {
      minWidth: 320,
      padding: spacing.lg,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      flexDirection: "row",
      justifyContent: "space-between",
      gap: spacing.md,
    },
    rowCopy: { flex: 1, gap: 4 },
    rowTitle: { color: colors.text, fontSize: 14, fontWeight: "900" },
    rowMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
    actions: { alignItems: "flex-end", gap: spacing.sm },
    form: { minWidth: 320, padding: spacing.lg, gap: spacing.lg },
    empty: { padding: spacing.lg, color: colors.textMuted },
    message: {
      color: colors.text,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      padding: spacing.md,
    },
  });
}
