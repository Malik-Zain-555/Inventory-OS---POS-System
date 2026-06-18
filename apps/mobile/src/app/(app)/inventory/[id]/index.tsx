import { router, useLocalSearchParams } from "expo-router";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { PageHeader } from "../../../../components/page-header";
import { Panel } from "../../../../components/panel";
import { ProductStatus } from "../../../../components/product-status";
import { Button } from "../../../../components/ui/button";
import {
  ErrorState,
  LoadingState,
} from "../../../../components/ui/screen-state";
import { useAsyncData } from "../../../../hooks/use-async-data";
import { api } from "../../../../lib/api";
import { useAuth } from "../../../../providers/auth-provider";
import { useSync } from "../../../../providers/sync-provider";
import { useTheme } from "../../../../providers/theme-provider";
import {
  formatCurrency,
  formatDate,
  formatQuantity,
} from "../../../../utils/format";
import { safeBack } from "../../../../utils/navigation";

function DetailValue({
  label,
  value,
  inverted = false,
}: {
  label: string;
  value: string;
  inverted?: boolean;
}) {
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);

  return (
    <View style={styles.detailValue}>
      <Text style={[styles.detailLabel, inverted ? styles.detailLabelDark : null]}>
        {label}
      </Text>
      <Text style={[styles.detailText, inverted ? styles.detailTextDark : null]}>
        {value}
      </Text>
    </View>
  );
}

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const { session } = useAuth();
  const { revision } = useSync();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const canManage = session?.user.role !== "CASHIER";
  const state = useAsyncData(() => api.product(id), [id, revision]);
  const compact = width < 760;

  if (state.loading && !state.data) {
    return <LoadingState label="Loading product details..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const product = state.data!;
  const batches = product.batches ?? [];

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
        title={product.name}
        subtitle={[
          product.brand,
          product.category?.name,
          product.sku ? `SKU ${product.sku}` : undefined,
        ]
          .filter(Boolean)
          .join(" · ")}
      >
        <Button variant="secondary" onPress={() => safeBack(router, "/inventory")}>
          Back
        </Button>
        {canManage ? (
          <Button
            icon="create-outline"
            onPress={() =>
              router.push({
                pathname: "/inventory/[id]/edit",
                params: { id: product.id },
              })
            }
          >
            Edit product
          </Button>
        ) : null}
      </PageHeader>

      <View style={styles.hero}>
        <View style={styles.heroTop}>
          <View>
            <Text style={styles.eyebrow}>Current stock</Text>
            <Text style={styles.stockValue}>
              {formatQuantity(product.stockQuantity)}
              <Text style={styles.stockUnit}> {product.unit}</Text>
            </Text>
          </View>
          <ProductStatus product={product} />
        </View>
        <View style={styles.heroGrid}>
          <DetailValue
            label="Minimum stock"
            value={`${formatQuantity(product.minimumStock)} ${product.unit}`}
            inverted
          />
          <DetailValue
            label="Sale price"
            value={formatCurrency(product.salePrice)}
            inverted
          />
          {product.purchasePrice !== undefined ? (
            <DetailValue
              label="Purchase price"
              value={formatCurrency(product.purchasePrice)}
              inverted
            />
          ) : null}
          <DetailValue
            label="Expiry tracking"
            value={product.trackExpiry ? "Enabled" : "Not enabled"}
            inverted
          />
        </View>
      </View>

      <View style={[styles.columns, compact ? styles.columnsCompact : null]}>
        <View style={styles.primary}>
          <Panel title="Product details" subtitle="Catalog information">
            <View style={styles.detailsGrid}>
              <DetailValue
                label="Category"
                value={product.category?.name ?? "Uncategorized"}
              />
              <DetailValue
                label="Default supplier"
                value={product.defaultSupplier?.name ?? "Not assigned"}
              />
              <DetailValue label="SKU" value={product.sku ?? "Not set"} />
              <DetailValue
                label="Barcode"
                value={product.barcode ?? "Not set"}
              />
              <DetailValue label="Unit" value={product.unit} />
              <DetailValue
                label="Last updated"
                value={formatDate(product.updatedAt)}
              />
            </View>
            {product.description ? (
              <View style={styles.description}>
                <Text style={styles.detailLabel}>Description</Text>
                <Text style={styles.descriptionText}>
                  {product.description}
                </Text>
              </View>
            ) : null}
          </Panel>
        </View>

        <View style={styles.secondary}>
          <Panel
            title="Stock batches"
            subtitle={`${batches.length} active batch${batches.length === 1 ? "" : "es"}`}
          >
            {batches.length === 0 ? (
              <View style={styles.emptyBatch}>
                <Text style={styles.emptyBatchTitle}>No active batches</Text>
                <Text style={styles.emptyBatchCopy}>
                  Stock receipts will appear here with quantity and expiry.
                </Text>
              </View>
            ) : (
              batches.map((batch) => (
                <View key={batch.id} style={styles.batchRow}>
                  <View style={styles.batchCopy}>
                    <Text style={styles.batchTitle}>
                      {batch.batchNumber || "Unnumbered batch"}
                    </Text>
                    <Text style={styles.batchMeta}>
                      {batch.expiryDate
                        ? `Expires ${formatDate(batch.expiryDate)}`
                        : "No expiry date"}
                    </Text>
                  </View>
                  <Text style={styles.batchQuantity}>
                    {formatQuantity(batch.quantityOnHand)} {product.unit}
                  </Text>
                </View>
              ))
            )}
          </Panel>
        </View>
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
  content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: 48 },
  contentCompact: { padding: spacing.lg },
  hero: {
    backgroundColor: colors.navy900,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.xl,
  },
  heroTop: {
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
  stockValue: {
    color: colors.white,
    fontSize: 36,
    lineHeight: 44,
    fontWeight: "900",
    marginTop: 3,
  },
  stockUnit: { color: "#B9C6D8", fontSize: 17, fontWeight: "700" },
  heroGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xl },
  columns: { flexDirection: "row", alignItems: "flex-start", gap: spacing.lg },
  columnsCompact: { flexDirection: "column" },
  primary: { flex: 1.2, minWidth: 0 },
  secondary: { flex: 0.8, minWidth: 0 },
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
  detailLabelDark: { color: "#93A4BA" },
  detailTextDark: { color: colors.white },
  description: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  descriptionText: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 21,
  },
  batchRow: {
    minHeight: 70,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  batchCopy: { flex: 1, minWidth: 0, gap: 4 },
  batchTitle: { color: colors.text, fontSize: 13, fontWeight: "800" },
  batchMeta: { color: colors.textMuted, fontSize: 12 },
  batchQuantity: { color: colors.text, fontSize: 13, fontWeight: "900" },
  emptyBatch: { minHeight: 150, justifyContent: "center", padding: spacing.xl },
  emptyBatchTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  emptyBatchCopy: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 19,
    marginTop: 4,
  },
  });
}
