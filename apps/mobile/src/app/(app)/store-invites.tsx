import { Redirect } from "expo-router";
import { useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { PageHeader } from "../../components/page-header";
import { Panel } from "../../components/panel";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { StatusTag } from "../../components/ui/status-tag";
import { ErrorState, LoadingState } from "../../components/ui/screen-state";
import { useAsyncData } from "../../hooks/use-async-data";
import { ApiError, api } from "../../lib/api";
import { useAuth } from "../../providers/auth-provider";
import { useTheme } from "../../providers/theme-provider";
import { formatDate } from "../../utils/format";

export default function StoreInvitesScreen() {
  const { session } = useAuth();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const [label, setLabel] = useState("");
  const [expiresInHours, setExpiresInHours] = useState("168");
  const [maxUses, setMaxUses] = useState("1");
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const state = useAsyncData(
    async () => {
      const [profile, invites] = await Promise.all([
        api.storeProfile(),
        api.storeInvites(),
      ]);
      return { profile, invites };
    },
    [revision],
  );

  if (!session?.user.permissions.includes("store.invites.manage")) {
    return <Redirect href="/dashboard" />;
  }

  if (state.loading && !state.data) return <LoadingState label="Loading invite codes..." />;
  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  async function createInvite() {
    setMessage("");
    try {
      const invite = await api.createStoreInvite({
        label: label.trim() || undefined,
        expiresInHours: Number(expiresInHours) || 168,
        maxUses: Number(maxUses) || 1,
      });
      setMessage(`Invite code: ${invite.code} | QR payload: ${invite.qrPayload}`);
      setLabel("");
      setRevision((value) => value + 1);
    } catch (caught) {
      setMessage(caught instanceof ApiError ? caught.message : "Invite could not be created.");
    }
  }

  async function revoke(id: string) {
    await api.revokeStoreInvite(id);
    setRevision((value) => value + 1);
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={state.refreshing} onRefresh={state.reload} />}
    >
      <PageHeader title="Store code and invites" subtitle="Codes only create approval requests. They never unlock data directly." />
      {message ? <Text style={styles.message}>{message}</Text> : null}
      <View style={styles.columns}>
        <Panel title="Store code" subtitle="Permanent code for staff access requests.">
          <View style={styles.form}>
            <Text style={styles.code}>{state.data?.profile.storeCode ?? "Not generated"}</Text>
            <Text style={styles.rowMeta}>{state.data?.profile.inviteQrCode ?? "No QR payload"}</Text>
          </View>
        </Panel>
        <Panel title="New invite" subtitle="Revocable, expiring QR/code invite.">
          <View style={styles.form}>
            <Field label="Label" value={label} onChangeText={setLabel} />
            <Field label="Expires in hours" value={expiresInHours} onChangeText={setExpiresInHours} keyboardType="number-pad" />
            <Field label="Max uses" value={maxUses} onChangeText={setMaxUses} keyboardType="number-pad" />
            <Button onPress={() => void createInvite()}>Generate invite</Button>
          </View>
        </Panel>
      </View>
      <Panel title="Active invite history">
        {(state.data?.invites ?? []).map((invite) => (
          <View key={invite.id} style={styles.row}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{invite.label ?? invite.codePrefix}</Text>
              <Text style={styles.rowMeta}>
                Uses {invite.useCount}/{invite.maxUses} | Expires {formatDate(invite.expiresAt)}
              </Text>
            </View>
            <View style={styles.actions}>
              <StatusTag tone={invite.revokedAt ? "danger" : "success"}>
                {invite.revokedAt ? "REVOKED" : "ACTIVE"}
              </StatusTag>
              {!invite.revokedAt ? (
                <Button variant="danger" onPress={() => void revoke(invite.id)}>
                  Revoke
                </Button>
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
    form: { minWidth: 320, padding: spacing.lg, gap: spacing.lg },
    code: { color: colors.text, fontSize: 30, fontWeight: "900", letterSpacing: 1 },
    row: { padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
    rowCopy: { flex: 1, gap: 4 },
    rowTitle: { color: colors.text, fontSize: 14, fontWeight: "900" },
    rowMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
    actions: { alignItems: "flex-end", gap: spacing.sm },
    message: { color: colors.text, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md },
  });
}
