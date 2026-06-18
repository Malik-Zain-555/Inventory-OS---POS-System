import { useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { ApiError } from "../lib/api";
import { useTheme } from "../providers/theme-provider";
import type { Customer, CustomerPayload } from "../types/api";
import { Button } from "./ui/button";
import { Field } from "./ui/field";

type CustomerFormValues = {
  name: string;
  phone: string;
  address: string;
  notes: string;
  creditDue: string;
};

const emptyValues: CustomerFormValues = {
  name: "",
  phone: "",
  address: "",
  notes: "",
  creditDue: "0",
};

function customerValues(customer: Customer): CustomerFormValues {
  return {
    name: customer.name,
    phone: customer.phone ?? "",
    address: customer.address ?? "",
    notes: customer.notes ?? "",
    creditDue: String(customer.creditDue ?? 0),
  };
}

function optional(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function CustomerForm({
  customer,
  onSubmit,
  onCancel,
}: {
  customer?: Customer;
  onSubmit(payload: CustomerPayload): Promise<void>;
  onCancel(): void;
}) {
  const { width } = useWindowDimensions();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const [values, setValues] = useState<CustomerFormValues>(() =>
    customer ? customerValues(customer) : emptyValues,
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const twoColumns = width >= 760;

  function update<Key extends keyof CustomerFormValues>(
    key: Key,
    value: CustomerFormValues[Key],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  }

  async function submit() {
    const nextErrors: Record<string, string> = {};
    const creditDue = Number(values.creditDue || 0);

    if (!values.name.trim()) nextErrors.name = "Customer name is required.";
    if (!Number.isFinite(creditDue) || creditDue < 0) {
      nextErrors.creditDue = "Enter a valid non-negative amount.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    try {
      await onSubmit({
        name: values.name.trim(),
        phone: optional(values.phone),
        address: optional(values.address),
        notes: optional(values.notes),
        creditDue,
      });
    } catch (caught) {
      setSubmitError(
        caught instanceof ApiError
          ? caught.message
          : "The customer could not be saved.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Customer profile</Text>
          <Text style={styles.sectionCopy}>
            Keep enough detail for counter staff to quickly recognize regular
            customers.
          </Text>
        </View>
        <View style={[styles.grid, twoColumns ? styles.twoColumns : null]}>
          <View style={styles.field}>
            <Field
              label="Customer name"
              placeholder="e.g. Amina Patel"
              value={values.name}
              error={errors.name}
              onChangeText={(value) => update("name", value)}
            />
          </View>
          <View style={styles.field}>
            <Field
              autoCapitalize="none"
              keyboardType="phone-pad"
              label="Phone"
              placeholder="Optional"
              value={values.phone}
              onChangeText={(value) => update("phone", value)}
            />
          </View>
          <View style={styles.field}>
            <Field
              keyboardType="decimal-pad"
              label="Credit / dues placeholder"
              placeholder="0.00"
              value={values.creditDue}
              error={errors.creditDue}
              onChangeText={(value) => update("creditDue", value)}
            />
          </View>
          <View style={styles.field}>
            <Field
              label="Address"
              placeholder="Optional address"
              value={values.address}
              onChangeText={(value) => update("address", value)}
            />
          </View>
        </View>
        <Field
          label="Notes"
          multiline
          numberOfLines={4}
          placeholder="Preferences, delivery notes, or credit reminders"
          style={styles.multiline}
          value={values.notes}
          onChangeText={(value) => update("notes", value)}
        />
      </View>

      <View style={styles.creditNote}>
        <Text style={styles.creditNoteTitle}>Credit tracking is a placeholder</Text>
        <Text style={styles.creditNoteCopy}>
          This field stores a visible due amount for now. Ledger-style credit
          payments can be added later without changing the profile workflow.
        </Text>
      </View>

      {submitError ? <Text style={styles.submitError}>{submitError}</Text> : null}
      <View style={styles.actions}>
        <Button variant="secondary" disabled={submitting} onPress={onCancel}>
          Cancel
        </Button>
        <Button
          icon="checkmark"
          loading={submitting}
          onPress={() => void submit()}
        >
          {customer ? "Save changes" : "Create customer"}
        </Button>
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
  scrollContent: { paddingBottom: spacing.xxxl, gap: spacing.lg },
  section: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.xl,
  },
  sectionHeading: { gap: 4 },
  sectionTitle: { color: colors.text, fontSize: 17, fontWeight: "800" },
  sectionCopy: { color: colors.textMuted, fontSize: 13, lineHeight: 19 },
  grid: { gap: spacing.lg },
  twoColumns: { flexDirection: "row", flexWrap: "wrap" },
  field: { flex: 1, minWidth: 260 },
  multiline: { minHeight: 92, textAlignVertical: "top", paddingTop: 12 },
  creditNote: {
    borderRadius: radius.md,
    backgroundColor: colors.amber100,
    padding: spacing.lg,
    gap: 4,
  },
  creditNoteTitle: { color: colors.amber600, fontSize: 13, fontWeight: "800" },
  creditNoteCopy: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  submitError: { color: colors.red600, fontSize: 13, lineHeight: 20 },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
  });
}
