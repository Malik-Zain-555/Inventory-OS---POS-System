import { Redirect, router, useLocalSearchParams } from "expo-router";
import { StyleSheet, View } from "react-native";

import { PageHeader } from "../../../components/page-header";
import { ProductForm } from "../../../components/product-form";
import {
  ErrorState,
  LoadingState,
} from "../../../components/ui/screen-state";
import { useAsyncData } from "../../../hooks/use-async-data";
import { api } from "../../../lib/api";
import { useAuth } from "../../../providers/auth-provider";
import { useSync } from "../../../providers/sync-provider";
import { useTheme } from "../../../providers/theme-provider";
import { safeBack } from "../../../utils/navigation";

export default function NewProductScreen() {
  const params = useLocalSearchParams<{ barcode?: string }>();
  const { session } = useAuth();
  const { revision } = useSync();
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);
  const initialBarcode = params.barcode?.trim();
  const state = useAsyncData(
    async () => {
      const [categories, suppliers] = await Promise.all([
        api.categories(),
        api.suppliers(),
      ]);
      return { categories, suppliers };
    },
    [revision],
  );

  if (session?.user.role === "CASHIER") {
    return <Redirect href="/inventory" />;
  }

  if (state.loading && !state.data) {
    return <LoadingState label="Preparing product form..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  return (
    <View style={styles.screen}>
      <View style={styles.content}>
        <PageHeader
          title="Add product"
          subtitle={
            initialBarcode
              ? `Barcode ${initialBarcode} is ready. Complete the product details.`
              : "Create a clean catalog record before receiving stock."
          }
        />
        <ProductForm
          initialBarcode={initialBarcode}
          categories={state.data?.categories ?? []}
          suppliers={state.data?.suppliers ?? []}
          onCancel={() => safeBack(router, "/inventory")}
          onSubmit={async (payload) => {
            const product = await api.createProduct(payload);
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
