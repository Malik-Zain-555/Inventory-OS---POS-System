import { router, useLocalSearchParams, type Href } from "expo-router";
import { StyleSheet, View } from "react-native";

import { CustomerForm } from "../../../../components/customer-form";
import { PageHeader } from "../../../../components/page-header";
import {
  ErrorState,
  LoadingState,
} from "../../../../components/ui/screen-state";
import { useAsyncData } from "../../../../hooks/use-async-data";
import { api } from "../../../../lib/api";
import { useSync } from "../../../../providers/sync-provider";
import { useTheme } from "../../../../providers/theme-provider";
import { safeBack } from "../../../../utils/navigation";

export default function EditCustomerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { revision } = useSync();
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);
  const state = useAsyncData(() => api.customer(id), [id, revision]);

  if (state.loading && !state.data) {
    return <LoadingState label="Loading customer..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const customer = state.data!;

  return (
    <View style={styles.screen}>
      <View style={styles.content}>
        <PageHeader
          title={`Edit ${customer.name}`}
          subtitle="Update profile details without touching purchase history."
        />
        <CustomerForm
          customer={customer}
          onCancel={() => safeBack(router, `/customers/${customer.id}` as Href)}
          onSubmit={async (payload) => {
            await api.updateCustomer(customer.id, payload);
            router.replace(`/customers/${customer.id}` as Href);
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
