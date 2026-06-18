import { Pressable, StyleSheet, Text, View } from "react-native";

import { useTheme } from "../providers/theme-provider";
import type { Product } from "../types/api";
import { formatCurrency, formatQuantity } from "../utils/format";
import { ProductStatus } from "./product-status";
import { Icon } from "./ui/icon";

export function ProductListItem({
  product,
  showCost,
  compact,
  onPress,
}: {
  product: Product;
  showCost: boolean;
  compact: boolean;
  onPress(): void;
}) {
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);

  if (compact) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          styles.card,
          pressed ? styles.pressed : null,
        ]}
      >
        <View style={styles.cardTop}>
          <View style={styles.productIdentity}>
            <View style={styles.productIcon}>
              <Icon name="cube-outline" size={20} color={colors.blue600} />
            </View>
            <View style={styles.identityCopy}>
              <Text numberOfLines={1} style={styles.name}>
                {product.name}
              </Text>
              <Text numberOfLines={1} style={styles.meta}>
                {product.sku ?? product.barcode ?? "No SKU"} ·{" "}
                {product.category?.name ?? "Uncategorized"}
              </Text>
            </View>
          </View>
          <Icon name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
        <View style={styles.cardBottom}>
          <View>
            <Text style={styles.mobileLabel}>Stock</Text>
            <Text style={styles.quantity}>
              {formatQuantity(product.stockQuantity)} {product.unit}
            </Text>
          </View>
          <View>
            <Text style={styles.mobileLabel}>Sale price</Text>
            <Text style={styles.price}>
              {formatCurrency(product.salePrice)}
            </Text>
          </View>
          <ProductStatus product={product} />
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        pressed ? styles.pressed : null,
      ]}
    >
      <View style={[styles.cell, styles.productCell]}>
        <View style={styles.productIcon}>
          <Icon name="cube-outline" size={20} color={colors.blue600} />
        </View>
        <View style={styles.identityCopy}>
          <Text numberOfLines={1} style={styles.name}>
            {product.name}
          </Text>
          <Text numberOfLines={1} style={styles.meta}>
            {product.brand || product.category?.name || "General inventory"}
          </Text>
        </View>
      </View>
      <Text style={[styles.cell, styles.sku]}>
        {product.sku ?? product.barcode ?? "—"}
      </Text>
      <Text style={[styles.cell, styles.stock]}>
        {formatQuantity(product.stockQuantity)} {product.unit}
      </Text>
      {showCost ? (
        <Text style={[styles.cell, styles.money]}>
          {formatCurrency(product.purchasePrice)}
        </Text>
      ) : null}
      <Text style={[styles.cell, styles.money]}>
        {formatCurrency(product.salePrice)}
      </Text>
      <View style={[styles.cell, styles.status]}>
        <ProductStatus product={product} />
      </View>
      <View style={styles.chevron}>
        <Icon name="chevron-forward" size={17} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

export function ProductTableHeader({ showCost }: { showCost: boolean }) {
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);

  return (
    <View style={styles.tableHeader}>
      <Text style={[styles.headerText, styles.productCell]}>Product</Text>
      <Text style={[styles.headerText, styles.sku]}>SKU / barcode</Text>
      <Text style={[styles.headerText, styles.stock]}>Stock</Text>
      {showCost ? (
        <Text style={[styles.headerText, styles.money]}>Cost</Text>
      ) : null}
      <Text style={[styles.headerText, styles.money]}>Sale price</Text>
      <Text style={[styles.headerText, styles.status]}>Status</Text>
      <View style={styles.chevron} />
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  row: {
    minHeight: 76,
    paddingHorizontal: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
  },
  tableHeader: {
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.canvas,
    flexDirection: "row",
    alignItems: "center",
  },
  headerText: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  cell: { paddingRight: spacing.md },
  productCell: {
    flex: 2.1,
    minWidth: 210,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  sku: { flex: 1.15, minWidth: 110, color: colors.textMuted, fontSize: 13 },
  stock: {
    flex: 0.9,
    minWidth: 90,
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  money: {
    flex: 0.85,
    minWidth: 86,
    color: colors.text,
    fontSize: 13,
    fontWeight: "700",
  },
  status: { flex: 1, minWidth: 100 },
  chevron: { width: 24, alignItems: "flex-end" },
  productIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  productIcon: {
    width: 40,
    height: 40,
    flexShrink: 0,
    borderRadius: 12,
    backgroundColor: colors.blue50,
    alignItems: "center",
    justifyContent: "center",
  },
  identityCopy: { flex: 1, minWidth: 0, gap: 3 },
  name: { color: colors.text, fontSize: 14, fontWeight: "800" },
  meta: { color: colors.textMuted, fontSize: 12 },
  card: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  cardBottom: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  mobileLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 3,
  },
  quantity: { color: colors.text, fontSize: 13, fontWeight: "800" },
  price: { color: colors.text, fontSize: 13, fontWeight: "800" },
  pressed: { opacity: 0.68 },
  });
}
