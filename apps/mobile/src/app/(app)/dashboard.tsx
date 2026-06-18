import { router, type Href } from "expo-router";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { MetricCard } from "../../components/metric-card";
import { PageHeader } from "../../components/page-header";
import { Panel } from "../../components/panel";
import { ProductStatus } from "../../components/product-status";
import { SyncStatusPanel } from "../../components/sync-status-panel";
import { Button } from "../../components/ui/button";
import { ErrorState, LoadingState } from "../../components/ui/screen-state";
import { StatusTag } from "../../components/ui/status-tag";
import { api } from "../../lib/api";
import {
  cancelExpiryNotificationForBatch,
  expiryAlertSeverity,
  scheduleExpiryNotificationsFromCache,
} from "../../lib/expiry-notifications";
import { useAuth } from "../../providers/auth-provider";
import { useSync } from "../../providers/sync-provider";
import { useTheme } from "../../providers/theme-provider";
import type {
  AppSettings,
  DevicePairingRequest,
  ExpiringBatch,
  MovementListResponse,
  Product,
  StaffRequest,
} from "../../types/api";
import {
  formatCurrency,
  formatDate,
  formatQuantity,
} from "../../utils/format";
import { useAsyncData } from "../../hooks/use-async-data";

type DashboardData = {
  settings: AppSettings;
  products: Product[];
  total: number;
  lowStock: Product[];
  expiring: ExpiringBatch[];
  movements: MovementListResponse["items"];
  pendingStaffRequests: StaffRequest[];
  pendingDevicePairings: DevicePairingRequest[];
};

export default function DashboardScreen() {
  const { width } = useWindowDimensions();
  const { session } = useAuth();
  const { revision } = useSync();
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);
  const canManage = session?.user.role !== "CASHIER";
  const canManageUsers = session?.user.permissions.includes("users.manage") ?? false;
  const canManageDevices =
    session?.user.permissions.includes("devices.manage") ?? false;
  const compact = width < 760;
  const state = useAsyncData<DashboardData>(
    async () => {
      const settings = await api.settings();
      const [
        products,
        lowStock,
        expiring,
        movementResult,
        pendingStaffRequests,
        pendingDevicePairings,
      ] =
        await Promise.all([
          api.products({ limit: 200 }),
          api.lowStock(),
          api.expiring(settings.expiryAlertDays),
          canManage
            ? api.movements(6)
            : Promise.resolve<MovementListResponse>({
                items: [],
                pagination: { total: 0, limit: 0, offset: 0 },
              }),
          canManageUsers ? api.staffRequests("PENDING") : Promise.resolve([]),
          canManageDevices
            ? api.devicePairingRequests("PENDING")
            : Promise.resolve([]),
        ]);

      return {
        settings,
        products: products.items,
        total: products.pagination.total,
        lowStock,
        expiring,
        movements: movementResult.items,
        pendingStaffRequests,
        pendingDevicePairings,
      };
    },
    [canManage, canManageDevices, canManageUsers, revision],
  );

  if (state.loading && !state.data) {
    return <LoadingState label="Preparing your inventory overview..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const data = state.data!;
  const inventoryValue = data.products.reduce(
    (total, product) =>
      total +
      Number(product.purchasePrice ?? product.salePrice) *
        Number(product.stockQuantity),
    0,
  );
  const urgentExpiryCount = data.expiring.filter(
    (batch) => expiryAlertSeverity(batch) !== "soon",
  ).length;
  const pendingApprovalCount =
    data.pendingStaffRequests.length + data.pendingDevicePairings.length;

  async function dismissExpiryAlert(batchId: string) {
    await api.dismissExpiryAlert(batchId);
    await cancelExpiryNotificationForBatch(batchId);
    await scheduleExpiryNotificationsFromCache();
    await state.reload();
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        compact ? styles.contentCompact : null,
      ]}
      refreshControl={
        <RefreshControl
          refreshing={state.refreshing}
          onRefresh={state.reload}
          tintColor={colors.blue600}
        />
      }
    >
      <PageHeader
        title="Good day, store team"
        subtitle="Here is what needs attention across your inventory."
      >
        {canManage ? (
          <Button
            icon="add"
            onPress={() => router.push("/inventory/new")}
          >
            Add product
          </Button>
        ) : null}
      </PageHeader>

      <SyncStatusPanel />

      <View style={styles.metrics}>
        <MetricCard
          label="Products"
          value={String(data.total)}
          helper="Active catalog items"
          icon="cube-outline"
        />
        <MetricCard
          label="Low stock"
          value={String(data.lowStock.length)}
          helper="At or below threshold"
          icon="trending-down-outline"
          tone={data.lowStock.length ? "amber" : "green"}
        />
        <MetricCard
          label="Expiring soon"
          value={String(data.expiring.length)}
          helper={`Batches within ${data.settings.expiryAlertDays} days`}
          icon="time-outline"
          tone={data.expiring.length ? "red" : "green"}
        />
        {canManage ? (
          <MetricCard
            label="Inventory value"
            value={formatCurrency(inventoryValue)}
            helper="Estimated purchase cost"
            icon="wallet-outline"
            tone="green"
          />
        ) : null}
        {canManageUsers || canManageDevices ? (
          <MetricCard
            label="Admin approvals"
            value={String(pendingApprovalCount)}
            helper="Staff requests and new devices"
            icon="people-outline"
            tone={pendingApprovalCount ? "amber" : "green"}
          />
        ) : null}
      </View>

      {pendingApprovalCount ? (
        <Panel
          title="Admin approvals"
          subtitle="Staff join requests and new device access waiting for review"
        >
          {data.pendingStaffRequests.length ? (
            <View style={styles.approvalRow}>
              <View style={styles.alertCopy}>
                <Text style={styles.alertName}>Pending staff requests</Text>
                <Text style={styles.alertMeta}>
                  {data.pendingStaffRequests.length} request
                  {data.pendingStaffRequests.length === 1 ? "" : "s"} waiting
                  for approval.
                </Text>
              </View>
              <Button
                variant="secondary"
                onPress={() => router.push("/staff-requests" as Href)}
              >
                Review
              </Button>
            </View>
          ) : null}
          {data.pendingDevicePairings.length ? (
            <View style={styles.approvalRow}>
              <View style={styles.alertCopy}>
                <Text style={styles.alertName}>New device approvals</Text>
                <Text style={styles.alertMeta}>
                  {data.pendingDevicePairings.length} device
                  {data.pendingDevicePairings.length === 1 ? "" : "s"} waiting
                  to be paired.
                </Text>
              </View>
              <Button
                variant="secondary"
                onPress={() => router.push("/devices" as Href)}
              >
                Review
              </Button>
            </View>
          ) : null}
        </Panel>
      ) : null}

      <View style={[styles.columns, compact ? styles.columnsCompact : null]}>
        <View style={styles.primaryColumn}>
          <Panel
            title="Stock alerts"
            subtitle="Products requiring a closer look"
            action={
              <Button
                variant="ghost"
                onPress={() =>
                  router.push({
                    pathname: "/inventory",
                    params: { filter: "low" },
                  })
                }
              >
                View inventory
              </Button>
            }
          >
            {data.lowStock.length === 0 ? (
              <View style={styles.emptyLine}>
                <Text style={styles.emptyTitle}>Stock levels look healthy</Text>
                <Text style={styles.emptyCopy}>
                  Nothing is currently at or below its minimum threshold.
                </Text>
              </View>
            ) : (
              data.lowStock.slice(0, 5).map((product) => (
                <Pressable
                  key={product.id}
                  onPress={() =>
                    router.push({
                      pathname: "/inventory/[id]",
                      params: { id: product.id },
                    })
                  }
                  style={({ pressed }) => [
                    styles.alertRow,
                    pressed ? styles.pressed : null,
                  ]}
                >
                  <View style={styles.alertCopy}>
                    <Text style={styles.alertName}>{product.name}</Text>
                    <Text style={styles.alertMeta}>
                      {formatQuantity(product.stockQuantity)} {product.unit} on
                      hand · minimum {formatQuantity(product.minimumStock)}
                    </Text>
                  </View>
                  <ProductStatus product={product} />
                </Pressable>
              ))
            )}
          </Panel>
        </View>

        <View style={styles.secondaryColumn}>
          <Panel
            title="Expiry watch"
            subtitle={`Next ${data.settings.expiryAlertDays} days`}
          >
            {data.expiring.length === 0 ? (
              <View style={styles.emptyLine}>
                <Text style={styles.emptyTitle}>No near-term expiries</Text>
                <Text style={styles.emptyCopy}>
                  Tracked batches are clear for the configured alert window.
                </Text>
              </View>
            ) : (
              <>
                <View style={styles.expiryCards}>
                  <View style={styles.expiryCard}>
                    <Text style={styles.expiryCardValue}>
                      {data.expiring.length}
                    </Text>
                    <Text style={styles.expiryCardLabel}>Open alerts</Text>
                  </View>
                  <View style={styles.expiryCard}>
                    <Text style={styles.expiryCardValue}>
                      {urgentExpiryCount}
                    </Text>
                    <Text style={styles.expiryCardLabel}>Expired or 7 days</Text>
                  </View>
                </View>
                {data.expiring.slice(0, 6).map((batch) => {
                  const severity = expiryAlertSeverity(batch);
                  return (
                    <View key={batch.id} style={styles.expiryRow}>
                      <Pressable
                        onPress={() =>
                          router.push({
                            pathname: "/inventory/[id]",
                            params: { id: batch.product.id },
                          })
                        }
                        style={({ pressed }) => [
                          styles.expiryMain,
                          pressed ? styles.pressed : null,
                        ]}
                      >
                        <View
                          style={[
                            styles.dateBadge,
                            severity === "expired" ? styles.dateBadgeDanger : null,
                          ]}
                        >
                          <Text
                            style={[
                              styles.dateBadgeText,
                              severity === "expired"
                                ? styles.dateBadgeTextDanger
                                : null,
                            ]}
                          >
                            {new Date(batch.expiryDate).getDate()}
                          </Text>
                        </View>
                        <View style={styles.alertCopy}>
                          <View style={styles.expiryTitleRow}>
                            <Text style={styles.alertName}>
                              {batch.product.name}
                            </Text>
                            <StatusTag
                              tone={
                                severity === "expired"
                                  ? "danger"
                                  : severity === "urgent"
                                    ? "warning"
                                    : "neutral"
                              }
                            >
                              {severity === "expired"
                                ? "Expired"
                                : severity === "urgent"
                                  ? "Urgent"
                                  : "Soon"}
                            </StatusTag>
                          </View>
                          <Text style={styles.alertMeta}>
                            {formatDate(batch.expiryDate)} ·{" "}
                            {formatQuantity(batch.quantityOnHand)}{" "}
                            {batch.product.unit} remaining
                          </Text>
                        </View>
                      </Pressable>
                      {canManage ? (
                        <Button
                          variant="ghost"
                          onPress={() => void dismissExpiryAlert(batch.id)}
                        >
                          Checked
                        </Button>
                      ) : null}
                    </View>
                  );
                })}
              </>
            )}
          </Panel>
        </View>
      </View>

      {canManage ? (
        <Panel title="Recent stock movement" subtitle="Latest ledger activity">
          {data.movements.length === 0 ? (
            <View style={styles.emptyLine}>
              <Text style={styles.emptyTitle}>No movement yet</Text>
              <Text style={styles.emptyCopy}>
                Receipts and adjustments will appear here.
              </Text>
            </View>
          ) : (
            data.movements.map((movement) => (
              <View key={movement.id} style={styles.movementRow}>
                <View style={styles.movementDot} />
                <View style={styles.alertCopy}>
                  <Text style={styles.alertName}>{movement.product.name}</Text>
                  <Text style={styles.alertMeta}>
                    {movement.reason || movement.type.replaceAll("_", " ")} ·{" "}
                    {formatDate(movement.occurredAt)}
                  </Text>
                </View>
                <Text
                  style={[
                    styles.delta,
                    Number(movement.quantityDelta) < 0
                      ? styles.deltaNegative
                      : styles.deltaPositive,
                  ]}
                >
                  {Number(movement.quantityDelta) > 0 ? "+" : ""}
                  {formatQuantity(movement.quantityDelta)}
                </Text>
              </View>
            ))
          )}
        </Panel>
      ) : null}
    </ScrollView>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: 48 },
  contentCompact: { padding: spacing.lg },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  columns: { flexDirection: "row", gap: spacing.lg, alignItems: "flex-start" },
  columnsCompact: { flexDirection: "column" },
  primaryColumn: { flex: 1.25, minWidth: 0 },
  secondaryColumn: { flex: 0.75, minWidth: 0 },
  alertRow: {
    minHeight: 70,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  expiryRow: {
    minHeight: 70,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  expiryMain: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  expiryCards: {
    padding: spacing.lg,
    paddingBottom: spacing.sm,
    flexDirection: "row",
    gap: spacing.md,
  },
  expiryCard: {
    flex: 1,
    minHeight: 78,
    borderRadius: 14,
    backgroundColor: colors.canvas,
    padding: spacing.md,
    justifyContent: "center",
    gap: 3,
  },
  expiryCardValue: { color: colors.text, fontSize: 24, fontWeight: "900" },
  expiryCardLabel: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: "700",
  },
  expiryTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flexWrap: "wrap",
  },
  alertCopy: { flex: 1, minWidth: 0, gap: 4 },
  alertName: { color: colors.text, fontSize: 13, fontWeight: "800" },
  alertMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  dateBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.amber100,
    alignItems: "center",
    justifyContent: "center",
  },
  dateBadgeDanger: { backgroundColor: colors.red100 },
  dateBadgeText: { color: colors.amber600, fontSize: 15, fontWeight: "900" },
  dateBadgeTextDanger: { color: colors.red600 },
  emptyLine: { minHeight: 150, justifyContent: "center", padding: spacing.xl },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: "800" },
  emptyCopy: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 4,
  },
  movementRow: {
    minHeight: 66,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  approvalRow: {
    minHeight: 68,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  movementDot: {
    width: 9,
    height: 9,
    borderRadius: 99,
    backgroundColor: colors.blue600,
  },
  delta: { fontSize: 13, fontWeight: "900" },
  deltaPositive: { color: colors.green600 },
  deltaNegative: { color: colors.red600 },
  pressed: { opacity: 0.65 },
  });
}
