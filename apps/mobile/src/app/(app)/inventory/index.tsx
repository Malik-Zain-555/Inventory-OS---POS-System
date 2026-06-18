import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";

import { PageHeader } from "../../../components/page-header";
import {
  ProductListItem,
  ProductTableHeader,
} from "../../../components/product-list-item";
import { Button } from "../../../components/ui/button";
import { Field } from "../../../components/ui/field";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../../components/ui/screen-state";
import { useAsyncData } from "../../../hooks/use-async-data";
import { api } from "../../../lib/api";
import { useAuth } from "../../../providers/auth-provider";
import { useSync } from "../../../providers/sync-provider";
import { useTheme } from "../../../providers/theme-provider";

export default function InventoryListScreen() {
  const params = useLocalSearchParams<{ filter?: string }>();
  const { width } = useWindowDimensions();
  const { session } = useAuth();
  const { revision } = useSync();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const [draftQuery, setDraftQuery] = useState("");
  const [query, setQuery] = useState("");
  const [lowStock, setLowStock] = useState(params.filter === "low");
  const compact = width < 860;
  const canManage = session?.user.role !== "CASHIER";
  const showCost = session?.user.role !== "CASHIER";

  const state = useAsyncData(
    () => api.products({ query, lowStock, limit: 200 }),
    [query, lowStock, revision],
  );

  function applySearch() {
    setQuery(draftQuery.trim());
  }

  if (state.loading && !state.data) {
    return <LoadingState label="Loading inventory..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const products = state.data?.items ?? [];

  return (
    <View style={styles.screen}>
      <FlatList
        data={products}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl
            refreshing={state.refreshing}
            onRefresh={state.reload}
            tintColor={colors.blue600}
          />
        }
        contentContainerStyle={[
          styles.content,
          compact ? styles.contentCompact : null,
          products.length === 0 ? styles.contentEmpty : null,
        ]}
        ListHeaderComponent={
          <View style={styles.headerArea}>
            <PageHeader
              title="Inventory"
              subtitle={`${state.data?.pagination.total ?? 0} products in your active catalog`}
            >
              <Button
                variant="secondary"
                icon="barcode-outline"
                onPress={() => router.push("/inventory/scan")}
              >
                Scan barcode
              </Button>
              {canManage ? (
                <Button
                  icon="add"
                  onPress={() => router.push("/inventory/new")}
                >
                  Add product
                </Button>
              ) : null}
            </PageHeader>
            <View style={styles.filters}>
              <View style={styles.search}>
                <Field
                  label="Search inventory"
                  icon="search-outline"
                  placeholder="Name, SKU, barcode, or brand"
                  returnKeyType="search"
                  value={draftQuery}
                  onChangeText={setDraftQuery}
                  onSubmitEditing={applySearch}
                />
              </View>
              <Button
                variant={lowStock ? "primary" : "secondary"}
                icon="trending-down-outline"
                onPress={() => setLowStock((current) => !current)}
              >
                Low stock
              </Button>
              <Button variant="secondary" onPress={applySearch}>
                Search
              </Button>
            </View>
            {products.length > 0 ? (
              <View style={styles.listShell}>
                {compact ? null : <ProductTableHeader showCost={showCost} />}
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <View
            style={[
              styles.listItemShell,
              index === 0 ? styles.firstItem : null,
            ]}
          >
            <ProductListItem
              product={item}
              compact={compact}
              showCost={showCost}
              onPress={() =>
                router.push({
                  pathname: "/inventory/[id]",
                  params: { id: item.id },
                })
              }
            />
          </View>
        )}
        ListEmptyComponent={
          <View style={styles.emptyShell}>
            <EmptyState
              title={lowStock ? "No low-stock products" : "No products found"}
              message={
                query
                  ? "Try a different search term or clear the low-stock filter."
                  : "Create the first product to start building your catalog."
              }
              actionLabel={canManage && !query ? "Add product" : undefined}
              onAction={
                canManage && !query
                  ? () => router.push("/inventory/new")
                  : undefined
              }
            />
          </View>
        }
      />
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
  content: { padding: spacing.xl, paddingBottom: 48 },
  contentCompact: { padding: spacing.lg },
  contentEmpty: { flexGrow: 1 },
  headerArea: { gap: spacing.xl },
  filters: {
    flexDirection: "row",
    alignItems: "flex-end",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  search: { flex: 1, minWidth: 260 },
  listShell: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    overflow: "hidden",
    marginTop: spacing.sm,
  },
  listItemShell: {
    backgroundColor: colors.surface,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  firstItem: {
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  emptyShell: {
    marginTop: spacing.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },
  });
}
