import { Redirect, router, useLocalSearchParams, type Href } from "expo-router";
import { StyleSheet, View } from "react-native";

import { PageHeader } from "../../../../components/page-header";
import { ProductForm } from "../../../../components/product-form";
import {
  ErrorState,
  LoadingState,
} from "../../../../components/ui/screen-state";
import { useAsyncData } from "../../../../hooks/use-async-data";
import { api } from "../../../../lib/api";
import { useAuth } from "../../../../providers/auth-provider";
import { useSync } from "../../../../providers/sync-provider";
import { useTheme } from "../../../../providers/theme-provider";
import { safeBack } from "../../../../utils/navigation";

export default function EditProductScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { revision } = useSync();
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);
  const state = useAsyncData(
    async () => {
      const [product, categories, suppliers] = await Promise.all([
        api.product(id),
        api.categories(),
        api.suppliers(),
      ]);
      return { product, categories, suppliers };
    },
    [id, revision],
  );

  if (session?.user.role === "CASHIER") {
    return <Redirect href={`/inventory/${id}`} />;
  }

  if (state.loading && !state.data) {
    return <LoadingState label="Loading product..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const product = state.data!.product;

  return (
    <View style={styles.screen}>
      <View style={styles.content}>
        <PageHeader
          title={`Edit ${product.name}`}
          subtitle="Update catalog details without changing stock history."
        />
        <ProductForm
          product={product}
          categories={state.data!.categories}
          suppliers={state.data!.suppliers}
          onCancel={() => safeBack(router, `/inventory/${product.id}` as Href)}
          onSubmit={async (payload) => {
            await api.updateProduct(product.id, payload);
            router.replace({
              pathname: "/inventory/[id]",
              params: { id: product.id },
            });
          }}
        />
      </View>
    </View>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { flex: 1, padding: spacing.xl, gap: spacing.xl },
  });
}
