import { Redirect } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { PageHeader } from "../../components/page-header";
import { Panel } from "../../components/panel";
import { Button } from "../../components/ui/button";
import { SelectField } from "../../components/ui/select-field";
import { StatusTag } from "../../components/ui/status-tag";
import { ErrorState, LoadingState } from "../../components/ui/screen-state";
import { useAsyncData } from "../../hooks/use-async-data";
import { ApiError, api } from "../../lib/api";
import { useAuth } from "../../providers/auth-provider";
import { useTheme } from "../../providers/theme-provider";
import { formatDate } from "../../utils/format";

export default function DevicesScreen() {
  const { session } = useAuth();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const [selectedPairingId, setSelectedPairingId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const state = useAsyncData(
    async () => {
      const [devices, pairings, users] = await Promise.all([
        api.devices(),
        api.devicePairingRequests("PENDING"),
        api.users({ limit: 200, status: "ACTIVE" }),
      ]);
      return { devices, pairings, users: users.items };
    },
    [revision],
  );

  if (!session?.user.permissions.includes("devices.manage")) {
    return <Redirect href="/dashboard" />;
  }

  if (state.loading && !state.data) return <LoadingState label="Loading devices..." />;
  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const userOptions =
    state.data?.users.map((user) => ({
      label: `${user.name} (${user.role})`,
      value: user.id,
    })) ?? [];

  async function approvePairing() {
    if (!selectedPairingId || !selectedUserId) return;
    setMessage("");
    try {
      await api.approveDevicePairing(selectedPairingId, {
        userId: selectedUserId,
        isTrusted: true,
      });
      setMessage("Device pairing approved. The device will sign in on its next poll.");
      setSelectedPairingId(null);
      setSelectedUserId("");
      setRevision((value) => value + 1);
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : "Approval failed.");
    }
  }

  async function revokeDevice(id: string) {
    await api.revokeDevice(id);
    setRevision((value) => value + 1);
  }

  async function trustDevice(id: string, isTrusted: boolean) {
    await api.updateDevice(id, { isTrusted });
    setRevision((value) => value + 1);
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={state.reload} />}
    >
      <PageHeader
        title="Device access"
        subtitle="View active devices, trust devices, revoke sessions, and approve pairing codes."
      />
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <View style={styles.columns}>
        <Panel title="Pending pairing requests" subtitle={`${state.data?.pairings.length ?? 0} waiting`}>
          {(state.data?.pairings ?? []).length === 0 ? (
            <Text style={styles.empty}>No pending device pairing requests.</Text>
          ) : (
            (state.data?.pairings ?? []).map((pairing) => (
              <View key={pairing.id} style={styles.row}>
                <View style={styles.rowCopy}>
                  <Text style={styles.rowTitle}>{pairing.deviceName}</Text>
                  <Text style={styles.rowMeta}>{pairing.deviceType} | {pairing.requestedEmail ?? "No email supplied"}</Text>
                  <Text style={styles.rowMeta}>Expires {formatDate(pairing.expiresAt)}</Text>
                </View>
                <Button
                  variant="secondary"
                  onPress={() => setSelectedPairingId(pairing.id)}
                >
                  Select
                </Button>
              </View>
            ))
          )}
        </Panel>
        <Panel title="Approve pairing" subtitle="Assign this device to a staff account.">
          <View style={styles.form}>
            <SelectField
              label="Staff account"
              placeholder="Select user"
              value={selectedUserId}
              options={userOptions}
              onChange={setSelectedUserId}
            />
            <Button
              disabled={!selectedPairingId || !selectedUserId}
              onPress={() => void approvePairing()}
            >
              Approve selected device
            </Button>
          </View>
        </Panel>
      </View>
      <Panel title="Known devices" subtitle="Revocation blocks refresh and device-aware access tokens.">
        {(state.data?.devices ?? []).map((device) => (
          <View key={device.id} style={styles.row}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{device.deviceName}</Text>
              <Text style={styles.rowMeta}>
                {device.user?.name ?? "Unknown user"} | {device.deviceType} | Last seen {formatDate(device.lastSeenAt)}
              </Text>
            </View>
            <View style={styles.actions}>
              <StatusTag tone={device.revokedAt ? "danger" : device.isTrusted ? "success" : "warning"}>
                {device.revokedAt ? "REVOKED" : device.isTrusted ? "TRUSTED" : "UNTRUSTED"}
              </StatusTag>
              {!device.revokedAt ? (
                <>
                  <Button variant="secondary" onPress={() => void trustDevice(device.id, !device.isTrusted)}>
                    {device.isTrusted ? "Untrust" : "Trust"}
                  </Button>
                  <Button variant="danger" onPress={() => void revokeDevice(device.id)}>
                    Revoke
                  </Button>
                </>
              ) : null}
            </View>
          </View>
        ))}
      </Panel>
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
    row: { padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
    rowCopy: { flex: 1, gap: 4 },
    rowTitle: { color: colors.text, fontSize: 14, fontWeight: "900" },
    rowMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
    actions: { alignItems: "flex-end", gap: spacing.sm },
    form: { minWidth: 320, padding: spacing.lg, gap: spacing.lg },
    empty: { padding: spacing.lg, color: colors.textMuted },
    message: { color: colors.text, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md },
  });
}
