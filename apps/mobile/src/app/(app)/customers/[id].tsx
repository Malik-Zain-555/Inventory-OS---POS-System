import { router, useLocalSearchParams, type Href } from "expo-router";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { PageHeader } from "../../../components/page-header";
import { Panel } from "../../../components/panel";
import { Button } from "../../../components/ui/button";
import {
  ErrorState,
  LoadingState,
} from "../../../components/ui/screen-state";
import { StatusTag } from "../../../components/ui/status-tag";
import { useAsyncData } from "../../../hooks/use-async-data";
import { api } from "../../../lib/api";
import { useSync } from "../../../providers/sync-provider";
import { useTheme } from "../../../providers/theme-provider";
import type { Sale } from "../../../types/api";
import { formatCurrency, formatDate, formatQuantity } from "../../../utils/format";
import { safeBack } from "../../../utils/navigation";

function DetailValue({ label, value }: { label: string; value: string }) {
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);

  return (
    <View style={styles.detailValue}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailText}>{value}</Text>
    </View>
  );
}

export default function CustomerDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { revision } = useSync();
  const { width } = useWindowDimensions();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const compact = width < 820;
  const state = useAsyncData(() => api.customer(id), [id, revision]);

  if (state.loading && !state.data) {
    return <LoadingState label="Loading customer profile..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const customer = state.data!;
  const sales = customer.sales ?? [];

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
        title={customer.name}
        subtitle={customer.phone || "Customer profile"}
      >
        <Button
          variant="secondary"
          onPress={() => safeBack(router, "/customers" as Href)}
        >
          Back
        </Button>
        <Button
          icon="create-outline"
          onPress={() =>
            router.push(`/customers/${customer.id}/edit` as Href)
          }
        >
          Edit customer
        </Button>
      </PageHeader>

      <View style={styles.hero}>
        <View>
          <Text style={styles.eyebrow}>Credit / dues placeholder</Text>
          <Text style={styles.dueValue}>
            {formatCurrency(customer.creditDue)}
          </Text>
        </View>
        {customer.syncStatus && customer.syncStatus !== "SYNCED" ? (
          <StatusTag
            tone={customer.syncStatus === "PENDING" ? "warning" : "danger"}
          >
            {customer.syncStatus === "PENDING" ? "Pending sync" : "Conflict"}
          </StatusTag>
        ) : (
          <StatusTag tone="success">Profile saved</StatusTag>
        )}
      </View>

      <View style={[styles.columns, compact ? styles.columnsCompact : null]}>
        <View style={styles.primary}>
          <Panel title="Customer details" subtitle="Profile and notes">
            <View style={styles.detailsGrid}>
              <DetailValue label="Phone" value={customer.phone ?? "Not set"} />
              <DetailValue
                label="Address"
                value={customer.address ?? "Not set"}
              />
              <DetailValue
                label="Purchases"
                value={String(customer.purchaseCount ?? sales.length)}
              />
              <DetailValue
                label="Last updated"
                value={formatDate(customer.updatedAt)}
              />
            </View>
            {customer.notes ? (
              <View style={styles.notes}>
                <Text style={styles.detailLabel}>Notes</Text>
                <Text style={styles.notesText}>{customer.notes}</Text>
              </View>
            ) : null}
          </Panel>
        </View>

        <View style={styles.secondary}>
          <Panel
            title="Purchase history"
            subtitle={`${sales.length} recent sale${sales.length === 1 ? "" : "s"}`}
          >
            {sales.length === 0 ? (
              <View style={styles.emptyHistory}>
                <Text style={styles.emptyTitle}>No purchases yet</Text>
                <Text style={styles.emptyCopy}>
                  POS receipts attached to this customer will appear here.
                </Text>
              </View>
            ) : (
              sales.map((sale) => <SaleRow key={sale.id} sale={sale} />)
            )}
          </Panel>
        </View>
      </View>
    </ScrollView>
  );
}

function SaleRow({ sale }: { sale: Sale }) {
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);

  return (
    <View style={styles.saleRow}>
      <View style={styles.saleCopy}>
        <Text style={styles.saleTitle}>{sale.receiptNumber}</Text>
        <Text style={styles.saleMeta}>
          {formatDate(sale.paidAt)} · {sale.items.length} item
          {sale.items.length === 1 ? "" : "s"}
        </Text>
        <Text style={styles.saleMeta}>
          {sale.items
            .slice(0, 2)
            .map(
              (item) =>
                `${formatQuantity(item.quantity)} x ${item.productName}`,
            )
            .join(", ")}
        </Text>
      </View>
      <View style={styles.saleRight}>
        <Text style={styles.saleTotal}>{formatCurrency(sale.total)}</Text>
        <Button
          variant="ghost"
          onPress={() =>
            router.push({
              pathname: "/pos/receipt/[id]",
              params: { id: sale.id },
            })
          }
        >
          Receipt
        </Button>
      </View>
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: 48 },
  contentCompact: { padding: spacing.lg },
  hero: {
    backgroundColor: colors.navy900,
    borderRadius: radius.lg,
    padding: spacing.xl,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.lg,
  },
  eyebrow: {
    color: "#93A4BA",
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  dueValue: {
    color: colors.white,
    fontSize: 36,
    lineHeight: 44,
    fontWeight: "900",
    marginTop: 3,
  },
  columns: { flexDirection: "row", alignItems: "flex-start", gap: spacing.lg },
  columnsCompact: { flexDirection: "column" },
  primary: { flex: 0.9, minWidth: 0 },
  secondary: { flex: 1.1, minWidth: 0 },
  detailsGrid: {
    padding: spacing.lg,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xl,
  },
  detailValue: { minWidth: 130, flex: 1, gap: 4 },
  detailLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  detailText: { color: colors.text, fontSize: 14, fontWeight: "700" },
  notes: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  notesText: { color: colors.textMuted, fontSize: 13, lineHeight: 21 },
  emptyHistory: { minHeight: 170, justifyContent: "center", padding: spacing.xl },
  emptyTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  emptyCopy: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 4,
  },
  saleRow: {
    minHeight: 88,
    padding: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  saleCopy: { flex: 1, minWidth: 0, gap: 4 },
  saleTitle: { color: colors.text, fontSize: 14, fontWeight: "900" },
  saleMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  saleRight: { alignItems: "flex-end", gap: 6 },
  saleTotal: { color: colors.text, fontSize: 15, fontWeight: "900" },
  });
}
