import { router, type Href } from "expo-router";
import { StyleSheet, View } from "react-native";

import { CustomerForm } from "../../../components/customer-form";
import { PageHeader } from "../../../components/page-header";
import { api } from "../../../lib/api";
import { useTheme } from "../../../providers/theme-provider";
import { safeBack } from "../../../utils/navigation";

export default function NewCustomerScreen() {
  const { colors, spacing } = useTheme();
  const styles = createStyles(colors, spacing);

  return (
    <View style={styles.screen}>
      <View style={styles.content}>
        <PageHeader
          title="Add customer"
          subtitle="Create a customer profile for receipts, purchase history, and dues placeholders."
        />
        <CustomerForm
          onCancel={() => safeBack(router, "/customers" as Href)}
          onSubmit={async (payload) => {
            const customer = await api.createCustomer(payload);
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
