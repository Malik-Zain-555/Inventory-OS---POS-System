import { Redirect } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";

import { PageHeader } from "../../components/page-header";
import { Panel } from "../../components/panel";
import { StatusTag } from "../../components/ui/status-tag";
import { useAuth } from "../../providers/auth-provider";
import { useTheme } from "../../providers/theme-provider";
import type { Permission, Role } from "../../types/api";

const roleMatrix: Record<Role, Permission[]> = {
  ADMIN: [
    "inventory.view", "inventory.create", "inventory.update", "inventory.delete",
    "product.costPrice.view", "pos.sell", "pos.discount", "pos.refund",
    "customers.view", "customers.create", "customers.update", "reports.view",
    "reports.profit.view", "users.manage", "settings.manage", "receipts.print",
    "receipts.export", "expiry.dismiss", "devices.manage", "audit.view",
    "store.invites.manage",
  ],
  MANAGER: [
    "inventory.view", "inventory.create", "inventory.update", "product.costPrice.view",
    "pos.sell", "pos.discount", "customers.view", "customers.create",
    "customers.update", "reports.view", "reports.profit.view", "receipts.print",
    "receipts.export", "expiry.dismiss",
  ],
  CASHIER: [
    "inventory.view", "pos.sell", "customers.view", "customers.create", "receipts.print",
  ],
};

export default function PermissionsScreen() {
  const { session } = useAuth();
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);

  if (!session?.user.permissions.includes("users.manage")) {
    return <Redirect href="/dashboard" />;
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <PageHeader
        title="Permission matrix"
        subtitle="Backend APIs enforce these permissions server-side. UI visibility follows the same permissions."
      />
      {(["ADMIN", "MANAGER", "CASHIER"] as Role[]).map((role) => (
        <Panel key={role} title={role} subtitle={`${roleMatrix[role].length} permissions`}>
          <View style={styles.grid}>
            {roleMatrix[role].map((permission) => (
              <StatusTag key={permission} tone="neutral">{permission}</StatusTag>
            ))}
          </View>
        </Panel>
      ))}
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
    grid: { padding: spacing.lg, flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  });
}
