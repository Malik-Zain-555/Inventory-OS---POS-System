import { router, type Href } from "expo-router";
import { useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { PageHeader } from "../../../components/page-header";
import { Button } from "../../../components/ui/button";
import { Field } from "../../../components/ui/field";
import { Icon } from "../../../components/ui/icon";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../../components/ui/screen-state";
import { StatusTag } from "../../../components/ui/status-tag";
import { useAsyncData } from "../../../hooks/use-async-data";
import { api } from "../../../lib/api";
import { useSync } from "../../../providers/sync-provider";
import { useTheme } from "../../../providers/theme-provider";
import type { Customer } from "../../../types/api";
import { formatCurrency } from "../../../utils/format";

export default function CustomerListScreen() {
  const { width } = useWindowDimensions();
  const { revision } = useSync();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const [draftQuery, setDraftQuery] = useState("");
  const [query, setQuery] = useState("");
  const compact = width < 760;
  const state = useAsyncData(
    () => api.customers({ query, limit: 200 }),
    [query, revision],
  );

  function applySearch() {
    setQuery(draftQuery.trim());
  }

  if (state.loading && !state.data) {
    return <LoadingState label="Loading customers..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const customers = state.data?.items ?? [];

  return (
    <View style={styles.screen}>
      <FlatList
        data={customers}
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
          customers.length === 0 ? styles.contentEmpty : null,
        ]}
        ListHeaderComponent={
          <View style={styles.headerArea}>
            <PageHeader
              title="Customers"
              subtitle={`${state.data?.pagination.total ?? 0} customer profiles`}
            >
              <Button
                icon="person-add-outline"
                onPress={() => router.push("/customers/new")}
              >
                Add customer
              </Button>
            </PageHeader>
            <View style={styles.filters}>
              <View style={styles.search}>
                <Field
                  label="Search customers"
                  icon="search-outline"
                  placeholder="Name, phone, address, or notes"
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
          </View>
        }
        renderItem={({ item }) => (
          <CustomerCard
            customer={item}
            onPress={() =>
              router.push(`/customers/${item.id}` as Href)
            }
          />
        )}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          <View style={styles.emptyShell}>
            <EmptyState
              title="No customers found"
              message={
                query
                  ? "Try a different search term."
                  : "Create regular customer profiles for purchase history and dues placeholders."
              }
              actionLabel={!query ? "Add customer" : undefined}
              onAction={!query ? () => router.push("/customers/new") : undefined}
            />
          </View>
        }
      />
    </View>
  );
}

function CustomerCard({
  customer,
  onPress,
}: {
  customer: Customer;
  onPress(): void;
}) {
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);

  return (
    <Pressable
      style={({ pressed }) => [styles.card, pressed ? styles.pressed : null]}
      onPress={onPress}
    >
      <View style={styles.avatar}>
        <Icon name="person-outline" size={22} color={colors.blue600} />
      </View>
      <View style={styles.cardCopy}>
        <View style={styles.nameRow}>
          <Text style={styles.name}>{customer.name}</Text>
          {customer.syncStatus && customer.syncStatus !== "SYNCED" ? (
            <StatusTag
              tone={customer.syncStatus === "PENDING" ? "warning" : "danger"}
            >
              {customer.syncStatus === "PENDING" ? "Pending" : "Conflict"}
            </StatusTag>
          ) : null}
        </View>
        <Text style={styles.meta}>
          {customer.phone || "No phone"} ·{" "}
          {customer.purchaseCount ?? customer.sales?.length ?? 0} purchase
          {(customer.purchaseCount ?? customer.sales?.length ?? 0) === 1
            ? ""
            : "s"}
        </Text>
        {customer.address ? (
          <Text style={styles.meta}>{customer.address}</Text>
        ) : null}
      </View>
      <View style={styles.dueBox}>
        <Text style={styles.dueLabel}>Dues</Text>
        <Text style={styles.dueValue}>{formatCurrency(customer.creditDue)}</Text>
      </View>
    </Pressable>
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
  content: { padding: spacing.xl, paddingBottom: 48 },
  contentCompact: { padding: spacing.lg },
  contentEmpty: { flexGrow: 1 },
  headerArea: { gap: spacing.xl, marginBottom: spacing.xl },
  filters: {
    flexDirection: "row",
    alignItems: "flex-end",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  search: { flex: 1, minWidth: 260 },
  card: {
    minHeight: 96,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    ...shadow,
  },
  pressed: { opacity: 0.75 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.blue50,
  },
  cardCopy: { flex: 1, minWidth: 0, gap: 5 },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: "900" },
  meta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  dueBox: { alignItems: "flex-end", gap: 3 },
  dueLabel: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  dueValue: { color: colors.text, fontSize: 15, fontWeight: "900" },
  separator: { height: spacing.md },
  emptyShell: {
    marginTop: spacing.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },
  });
}
