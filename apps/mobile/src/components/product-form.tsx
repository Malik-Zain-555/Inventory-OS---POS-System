import { useMemo, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { ApiError } from "../lib/api";
import { useTheme } from "../providers/theme-provider";
import type {
  Category,
  Product,
  ProductPayload,
  Supplier,
} from "../types/api";
import { Button } from "./ui/button";
import { Field } from "./ui/field";
import { SelectField } from "./ui/select-field";

type ProductFormValues = {
  name: string;
  brand: string;
  categoryId: string;
  defaultSupplierId: string;
  sku: string;
  barcode: string;
  unit: string;
  purchasePrice: string;
  salePrice: string;
  minimumStock: string;
  description: string;
  trackExpiry: boolean;
};

const emptyValues: ProductFormValues = {
  name: "",
  brand: "",
  categoryId: "",
  defaultSupplierId: "",
  sku: "",
  barcode: "",
  unit: "unit",
  purchasePrice: "0",
  salePrice: "0",
  minimumStock: "0",
  description: "",
  trackExpiry: false,
};

function productValues(product: Product): ProductFormValues {
  return {
    name: product.name,
    brand: product.brand ?? "",
    categoryId: product.category?.id ?? "",
    defaultSupplierId: product.defaultSupplier?.id ?? "",
    sku: product.sku ?? "",
    barcode: product.barcode ?? "",
    unit: product.unit,
    purchasePrice: String(product.purchasePrice ?? 0),
    salePrice: String(product.salePrice),
    minimumStock: String(product.minimumStock),
    description: product.description ?? "",
    trackExpiry: product.trackExpiry,
  };
}

function optional(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed ? trimmed : undefined;
}

export function ProductForm({
  product,
  initialBarcode,
  categories,
  suppliers,
  onSubmit,
  onCancel,
}: {
  product?: Product;
  initialBarcode?: string;
  categories: Category[];
  suppliers: Supplier[];
  onSubmit(payload: ProductPayload): Promise<void>;
  onCancel(): void;
}) {
  const { width } = useWindowDimensions();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const [values, setValues] = useState<ProductFormValues>(
    () =>
      product
        ? productValues(product)
        : {
            ...emptyValues,
            barcode: initialBarcode?.trim() ?? "",
          },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const twoColumns = width >= 760;

  const categoryOptions = useMemo(
    () => [
      { label: "No category", value: "" },
      ...categories.map((category) => ({
        label: category.name,
        value: category.id,
      })),
    ],
    [categories],
  );
  const supplierOptions = useMemo(
    () => [
      { label: "No default supplier", value: "" },
      ...suppliers.map((supplier) => ({
        label: supplier.name,
        value: supplier.id,
      })),
    ],
    [suppliers],
  );

  function update<Key extends keyof ProductFormValues>(
    key: Key,
    value: ProductFormValues[Key],
  ) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: "" }));
  }

  async function submit() {
    const nextErrors: Record<string, string> = {};
    const purchasePrice = Number(values.purchasePrice);
    const salePrice = Number(values.salePrice);
    const minimumStock = Number(values.minimumStock);

    if (!values.name.trim()) nextErrors.name = "Product name is required.";
    if (!values.unit.trim()) nextErrors.unit = "Unit is required.";
    if (!Number.isFinite(purchasePrice) || purchasePrice < 0) {
      nextErrors.purchasePrice = "Enter a valid non-negative price.";
    }
    if (!Number.isFinite(salePrice) || salePrice < 0) {
      nextErrors.salePrice = "Enter a valid non-negative price.";
    }
    if (!Number.isFinite(minimumStock) || minimumStock < 0) {
      nextErrors.minimumStock = "Enter a valid non-negative quantity.";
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
        description: optional(values.description),
        brand: optional(values.brand),
        sku: optional(values.sku),
        barcode: optional(values.barcode),
        unit: values.unit.trim(),
        categoryId: optional(values.categoryId),
        defaultSupplierId: optional(values.defaultSupplierId),
        purchasePrice,
        salePrice,
        minimumStock,
        trackExpiry: values.trackExpiry,
      });
    } catch (caught) {
      setSubmitError(
        caught instanceof ApiError
          ? caught.message
          : "The product could not be saved.",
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
          <Text style={styles.sectionTitle}>Product information</Text>
          <Text style={styles.sectionCopy}>
            Keep labels short and recognizable for staff at the counter.
          </Text>
        </View>
        <View style={[styles.grid, twoColumns ? styles.twoColumns : null]}>
          <View style={styles.field}>
            <Field
              label="Product name"
              placeholder="e.g. Whole milk 1L"
              value={values.name}
              error={errors.name}
              onChangeText={(value) => update("name", value)}
            />
          </View>
          <View style={styles.field}>
            <Field
              label="Brand"
              placeholder="Optional"
              value={values.brand}
              onChangeText={(value) => update("brand", value)}
            />
          </View>
          <View style={styles.field}>
            <SelectField
              label="Category"
              placeholder="Choose a category"
              value={values.categoryId}
              options={categoryOptions}
              onChange={(value) => update("categoryId", value)}
            />
          </View>
          <View style={styles.field}>
            <SelectField
              label="Default supplier"
              placeholder="Choose a supplier"
              value={values.defaultSupplierId}
              options={supplierOptions}
              onChange={(value) => update("defaultSupplierId", value)}
            />
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Codes and pricing</Text>
          <Text style={styles.sectionCopy}>
            SKU and barcode must be unique within this store.
          </Text>
        </View>
        <View style={[styles.grid, twoColumns ? styles.twoColumns : null]}>
          <View style={styles.field}>
            <Field
              autoCapitalize="characters"
              label="SKU"
              placeholder="Optional internal code"
              value={values.sku}
              onChangeText={(value) => update("sku", value)}
            />
          </View>
          <View style={styles.field}>
            <Field
              autoCapitalize="none"
              autoCorrect={false}
              label="Barcode"
              placeholder="Optional barcode or label code"
              value={values.barcode}
              onChangeText={(value) => update("barcode", value)}
            />
          </View>
          <View style={styles.field}>
            <Field
              keyboardType="decimal-pad"
              label="Purchase price"
              placeholder="0.00"
              value={values.purchasePrice}
              error={errors.purchasePrice}
              onChangeText={(value) => update("purchasePrice", value)}
            />
          </View>
          <View style={styles.field}>
            <Field
              keyboardType="decimal-pad"
              label="Sale price"
              placeholder="0.00"
              value={values.salePrice}
              error={errors.salePrice}
              onChangeText={(value) => update("salePrice", value)}
            />
          </View>
          <View style={styles.field}>
            <Field
              label="Unit"
              placeholder="unit, box, kg..."
              value={values.unit}
              error={errors.unit}
              onChangeText={(value) => update("unit", value)}
            />
          </View>
          <View style={styles.field}>
            <Field
              keyboardType="decimal-pad"
              label="Low-stock threshold"
              placeholder="0"
              value={values.minimumStock}
              error={errors.minimumStock}
              onChangeText={(value) => update("minimumStock", value)}
            />
          </View>
        </View>
      </View>

      <View style={styles.section}>
        <View style={styles.sectionHeading}>
          <Text style={styles.sectionTitle}>Tracking preferences</Text>
        </View>
        <View style={styles.toggleRow}>
          <View style={styles.toggleCopy}>
            <Text style={styles.toggleTitle}>Track expiry by batch</Text>
            <Text style={styles.sectionCopy}>
              Future stock receipts will require an expiry date.
            </Text>
          </View>
          <Switch
            trackColor={{ false: colors.borderStrong, true: colors.blue600 }}
            thumbColor={colors.white}
            value={values.trackExpiry}
            onValueChange={(value) => update("trackExpiry", value)}
          />
        </View>
        <Field
          label="Description or notes"
          multiline
          numberOfLines={4}
          placeholder="Optional notes for staff"
          style={styles.multiline}
          value={values.description}
          onChangeText={(value) => update("description", value)}
        />
      </View>

      <View style={styles.stockNote}>
        <Text style={styles.stockNoteTitle}>Stock is movement-based</Text>
        <Text style={styles.stockNoteCopy}>
          Product setup does not change quantity. Receive or adjust stock
          through the inventory ledger so every change remains traceable.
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
          {product ? "Save changes" : "Create product"}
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
  toggleRow: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xl,
  },
  toggleCopy: { flex: 1, gap: 4 },
  toggleTitle: { color: colors.text, fontSize: 14, fontWeight: "800" },
  multiline: { minHeight: 92, textAlignVertical: "top", paddingTop: 12 },
  stockNote: {
    borderRadius: radius.md,
    backgroundColor: colors.blue50,
    padding: spacing.lg,
    gap: 4,
  },
  stockNoteTitle: { color: colors.blue700, fontSize: 13, fontWeight: "800" },
  stockNoteCopy: {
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
