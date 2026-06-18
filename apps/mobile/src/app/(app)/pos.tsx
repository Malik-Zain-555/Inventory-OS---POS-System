import { router } from "expo-router";
import { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { PageHeader } from "../../components/page-header";
import { ProductStatus } from "../../components/product-status";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Icon } from "../../components/ui/icon";
import { SelectField } from "../../components/ui/select-field";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/ui/screen-state";
import { useAsyncData } from "../../hooks/use-async-data";
import { useUsbBarcodeScanner } from "../../hooks/use-usb-barcode-scanner";
import { api, ApiError } from "../../lib/api";
import { useSync } from "../../providers/sync-provider";
import { useTheme } from "../../providers/theme-provider";
import type { Customer, Product } from "../../types/api";
import { formatCurrency, formatQuantity } from "../../utils/format";

type CartItem = {
  product: Product;
  quantity: number;
  unitPrice: number;
};

export default function PosScreen() {
  const { width } = useWindowDimensions();
  const { revision, online } = useSync();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const [query, setQuery] = useState("");
  const [draftQuery, setDraftQuery] = useState("");
  const [barcode, setBarcode] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [discount, setDiscount] = useState("0");
  const [error, setError] = useState("");
  const [checkingBarcode, setCheckingBarcode] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const twoColumns = width >= 980;
  const state = useAsyncData(
    () => api.products({ query, limit: 20 }),
    [query, revision],
  );
  const customerState = useAsyncData(
    () => api.customers({ limit: 100 }),
    [revision],
  );

  const totals = useMemo(() => {
    const subtotal = cart.reduce(
      (sum, item) => sum + item.quantity * item.unitPrice,
      0,
    );
    const discountAmount = Number(discount || 0);
    return {
      subtotal,
      discountAmount: Number.isFinite(discountAmount)
        ? Math.max(discountAmount, 0)
        : 0,
      total: Math.max(
        subtotal -
          (Number.isFinite(discountAmount) ? Math.max(discountAmount, 0) : 0),
        0,
      ),
    };
  }, [cart, discount]);

  function applySearch() {
    setQuery(draftQuery.trim());
  }

  function addProduct(product: Product) {
    setError("");
    const stock = Number(product.stockQuantity);
    if (stock <= 0) {
      setError(`${product.name} is out of stock.`);
      return;
    }

    const existing = cart.find((item) => item.product.id === product.id);
    if (existing && existing.quantity + 1 > stock) {
      setError(`Only ${formatQuantity(stock)} ${product.unit} available.`);
      return;
    }

    setCart((current) => {
      if (current.some((item) => item.product.id === product.id)) {
        return current.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }

      return [
        ...current,
        {
          product,
          quantity: 1,
          unitPrice: Number(product.salePrice),
        },
      ];
    });
  }

  function updateQuantity(productId: string, quantity: number) {
    setCart((current) =>
      current.flatMap((item) => {
        if (item.product.id !== productId) return [item];
        const stock = Number(item.product.stockQuantity);
        const nextQuantity = Math.min(Math.max(quantity, 0), stock);
        return nextQuantity === 0 ? [] : [{ ...item, quantity: nextQuantity }];
      }),
    );
  }

  async function addByBarcode(scannedBarcode = barcode) {
    const value = scannedBarcode.trim();
    if (!value) {
      setError("Enter a barcode.");
      return;
    }

    setCheckingBarcode(true);
    setError("");
    try {
      const product = await api.productByBarcode(value);
      if (!product) {
        setError("No product uses this barcode.");
        return;
      }
      addProduct(product);
      setBarcode("");
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Barcode lookup failed.",
      );
    } finally {
      setCheckingBarcode(false);
    }
  }

  useUsbBarcodeScanner((scannedBarcode) => {
    setBarcode(scannedBarcode);
    void addByBarcode(scannedBarcode);
  });

  async function completeSale() {
    if (cart.length === 0) {
      setError("Add at least one item to the cart.");
      return;
    }

    setCheckingOut(true);
    setError("");
    try {
      const sale = await api.createSale({
        customerId: selectedCustomerId || undefined,
        items: cart.map((item) => ({
          productId: item.product.id,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
        discountAmount: totals.discountAmount,
        taxAmount: 0,
        paymentMethod: "cash",
      });
      setCart([]);
      router.replace({
        pathname: "/pos/receipt/[id]",
        params: { id: sale.id },
      });
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "The sale could not be completed.",
      );
    } finally {
      setCheckingOut(false);
    }
  }

  const products = state.data?.items ?? [];
  const customers = customerState.data?.items ?? [];
  const selectedCustomer = customers.find(
    (customer) => customer.id === selectedCustomerId,
  );
  const customerOptions = [
    { label: "Walk-in customer", value: "" },
    ...customers.map((customer: Customer) => ({
      label: customer.phone
        ? `${customer.name} · ${customer.phone}`
        : customer.name,
      value: customer.id,
    })),
  ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <PageHeader
        title="POS cashier"
        subtitle={
          online
            ? "Add products by search or barcode, then complete the sale."
            : "Offline mode: receipts are saved locally and sync later."
        }
      />

      <View style={[styles.layout, twoColumns ? styles.layoutWide : null]}>
        <View style={styles.catalog}>
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Find products</Text>
            <Text style={styles.scannerHint}>
              USB scanner ready: scan any barcode from this POS screen, or use
              the field below for manual entry.
            </Text>
            <View style={styles.searchRow}>
              <View style={styles.searchField}>
                <Field
                  icon="search-outline"
                  label="Search"
                  placeholder="Name, SKU, barcode, or brand"
                  returnKeyType="search"
                  value={draftQuery}
                  onChangeText={setDraftQuery}
                  onSubmitEditing={applySearch}
                />
              </View>
              <Button variant="secondary" onPress={applySearch}>
                Search
              </Button>
            </View>
            <View style={styles.searchRow}>
              <View style={styles.searchField}>
                <Field
                  autoCapitalize="none"
                  autoCorrect={false}
                  icon="barcode-outline"
                  label="Barcode add-to-cart"
                  placeholder="Scan or type barcode"
                  returnKeyType="done"
                  value={barcode}
                  onChangeText={setBarcode}
                  onSubmitEditing={() => void addByBarcode()}
                />
              </View>
              <Button
                icon="barcode-outline"
                loading={checkingBarcode}
                onPress={() => void addByBarcode()}
              >
                Add
              </Button>
            </View>
          </View>

          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Product results</Text>
            {state.loading && !state.data ? (
              <LoadingState label="Loading products..." />
            ) : state.error && !state.data ? (
              <ErrorState message={state.error.message} onRetry={state.reload} />
            ) : products.length === 0 ? (
              <EmptyState
                title="No products found"
                message="Search by product name, SKU, barcode, or brand."
              />
            ) : (
              <View style={styles.productList}>
                {products.map((product) => (
                  <Pressable
                    key={product.id}
                    style={({ pressed }) => [
                      styles.productRow,
                      pressed ? styles.pressed : null,
                    ]}
                    onPress={() => addProduct(product)}
                  >
                    <View style={styles.productIcon}>
                      <Icon
                        name="cube-outline"
                        size={20}
                        color={colors.blue600}
                      />
                    </View>
                    <View style={styles.productCopy}>
                      <Text style={styles.productName}>{product.name}</Text>
                      <Text style={styles.productMeta}>
                        {product.sku ?? product.barcode ?? "No SKU"} ·{" "}
                        {formatQuantity(product.stockQuantity)} {product.unit}
                      </Text>
                    </View>
                    <View style={styles.productRight}>
                      <Text style={styles.price}>
                        {formatCurrency(product.salePrice)}
                      </Text>
                      <ProductStatus product={product} />
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </View>
        </View>

        <View style={styles.cartPanel}>
          <View style={styles.cartHeader}>
            <View>
              <Text style={styles.panelTitle}>Cart</Text>
              <Text style={styles.cartSubcopy}>
                {cart.length} line item{cart.length === 1 ? "" : "s"}
              </Text>
            </View>
            <Button
              variant="ghost"
              disabled={cart.length === 0}
              onPress={() => setCart([])}
            >
              Clear
            </Button>
          </View>

          {cart.length === 0 ? (
            <View style={styles.cartEmpty}>
              <Icon name="cart-outline" size={34} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>Cart is empty</Text>
              <Text style={styles.cartSubcopy}>
                Search or enter a barcode to add products.
              </Text>
            </View>
          ) : (
            <View style={styles.cartList}>
              {cart.map((item) => (
                <View key={item.product.id} style={styles.cartItem}>
                  <View style={styles.cartItemTop}>
                    <View style={styles.cartItemCopy}>
                      <Text style={styles.cartItemName}>
                        {item.product.name}
                      </Text>
                      <Text style={styles.cartSubcopy}>
                        {formatCurrency(item.unitPrice)} each
                      </Text>
                    </View>
                    <Text style={styles.cartLineTotal}>
                      {formatCurrency(item.quantity * item.unitPrice)}
                    </Text>
                  </View>
                  <View style={styles.quantityRow}>
                    <Button
                      variant="secondary"
                      onPress={() =>
                        updateQuantity(item.product.id, item.quantity - 1)
                      }
                    >
                      -
                    </Button>
                    <Text style={styles.quantityText}>
                      {formatQuantity(item.quantity)}
                    </Text>
                    <Button
                      variant="secondary"
                      onPress={() =>
                        updateQuantity(item.product.id, item.quantity + 1)
                      }
                    >
                      +
                    </Button>
                  </View>
                </View>
              ))}
            </View>
          )}

          <View style={styles.customerBlock}>
            <View style={styles.customerHeader}>
              <Text style={styles.customerTitle}>Customer</Text>
              <Button
                variant="ghost"
                onPress={() => router.push("/customers/new")}
              >
                Add customer
              </Button>
            </View>
            <SelectField
              label="Attach to sale"
              placeholder="Walk-in customer"
              value={selectedCustomerId}
              options={customerOptions}
              onChange={setSelectedCustomerId}
            />
            {selectedCustomer ? (
              <Text style={styles.customerMeta}>
                Dues placeholder: {formatCurrency(selectedCustomer.creditDue)}
              </Text>
            ) : customerState.error ? (
              <Text style={styles.customerMeta}>
                Customer list unavailable offline until cached.
              </Text>
            ) : null}
          </View>

          <Field
            keyboardType="decimal-pad"
            label="Discount"
            placeholder="0.00"
            value={discount}
            onChangeText={setDiscount}
          />

          <View style={styles.totals}>
            <TotalRow label="Subtotal" value={totals.subtotal} />
            <TotalRow label="Discount" value={totals.discountAmount} />
            <TotalRow label="Tax" value={0} />
            <View style={styles.totalDivider} />
            <TotalRow label="Total" value={totals.total} strong />
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <Icon name="alert-circle-outline" size={18} color={colors.red600} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Button
            icon="receipt-outline"
            loading={checkingOut}
            disabled={cart.length === 0}
            onPress={() => void completeSale()}
          >
            Complete sale
          </Button>
        </View>
      </View>
    </ScrollView>
  );
}

function TotalRow({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) {
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);

  return (
    <View style={styles.totalRow}>
      <Text style={[styles.totalLabel, strong ? styles.totalStrong : null]}>
        {label}
      </Text>
      <Text style={[styles.totalValue, strong ? styles.totalStrong : null]}>
        {formatCurrency(value)}
      </Text>
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
  shadow: ReturnType<typeof useTheme>["shadow"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.xl, paddingBottom: spacing.xxxl, gap: spacing.xl },
  layout: { gap: spacing.xl },
  layoutWide: { flexDirection: "row", alignItems: "flex-start" },
  catalog: { flex: 1.5, gap: spacing.xl, minWidth: 0 },
  panel: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.lg,
    ...shadow,
  },
  panelTitle: { color: colors.text, fontSize: 18, fontWeight: "900" },
  scannerHint: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  searchRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  searchField: { flex: 1, minWidth: 240 },
  productList: { gap: spacing.sm },
  productRow: {
    minHeight: 78,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: spacing.md,
  },
  pressed: { opacity: 0.75 },
  productIcon: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.blue50,
  },
  productCopy: { flex: 1, minWidth: 0, gap: 4 },
  productName: { color: colors.text, fontSize: 14, fontWeight: "800" },
  productMeta: { color: colors.textMuted, fontSize: 12 },
  productRight: { alignItems: "flex-end", gap: 6 },
  price: { color: colors.text, fontSize: 14, fontWeight: "900" },
  cartPanel: {
    flex: 1,
    minWidth: 310,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.lg,
    ...shadow,
  },
  cartHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  cartSubcopy: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  cartEmpty: {
    minHeight: 170,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    padding: spacing.xl,
  },
  emptyTitle: { color: colors.text, fontSize: 15, fontWeight: "900" },
  cartList: { gap: spacing.sm },
  customerBlock: {
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  customerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  customerTitle: { color: colors.text, fontSize: 14, fontWeight: "900" },
  customerMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  cartItem: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  cartItemTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  cartItemCopy: { flex: 1, minWidth: 0 },
  cartItemName: { color: colors.text, fontSize: 14, fontWeight: "800" },
  cartLineTotal: { color: colors.text, fontSize: 14, fontWeight: "900" },
  quantityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
  quantityText: {
    minWidth: 44,
    color: colors.text,
    fontSize: 15,
    fontWeight: "900",
    textAlign: "center",
  },
  totals: {
    borderRadius: radius.md,
    backgroundColor: colors.canvas,
    padding: spacing.md,
    gap: spacing.sm,
  },
  totalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  totalLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  totalValue: { color: colors.text, fontSize: 13, fontWeight: "800" },
  totalStrong: { color: colors.text, fontSize: 18, fontWeight: "900" },
  totalDivider: { height: 1, backgroundColor: colors.border },
  errorBox: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.red100,
  },
  errorText: { flex: 1, color: colors.red600, fontSize: 13, lineHeight: 19 },
  });
}
