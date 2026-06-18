import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";

import { PageHeader } from "../../../../components/page-header";
import { Button } from "../../../../components/ui/button";
import {
  ErrorState,
  LoadingState,
} from "../../../../components/ui/screen-state";
import { StatusTag } from "../../../../components/ui/status-tag";
import { useAsyncData } from "../../../../hooks/use-async-data";
import { api } from "../../../../lib/api";
import { desktopBridge } from "../../../../lib/desktop";
import { useAuth } from "../../../../providers/auth-provider";
import { useSync } from "../../../../providers/sync-provider";
import { useTheme } from "../../../../providers/theme-provider";
import type { AppSettings, Sale } from "../../../../types/api";
import { formatCurrency, formatDate, formatQuantity } from "../../../../utils/format";

type ReceiptData = {
  sale: Sale;
  settings: AppSettings | null;
};

export default function ReceiptScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const { revision } = useSync();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const id = String(params.id ?? "");
  const bridge = desktopBridge();
  const automationRef = useRef<string | null>(null);
  const [actionMessage, setActionMessage] = useState("");
  const [printing, setPrinting] = useState(false);
  const [savingPdf, setSavingPdf] = useState(false);
  const [savingImage, setSavingImage] = useState(false);
  const canPrint = session?.user.permissions.includes("receipts.print") ?? false;
  const canExport = session?.user.permissions.includes("receipts.export") ?? false;
  const state = useAsyncData<ReceiptData>(
    async () => {
      const [sale, settings] = await Promise.all([
        api.sale(id),
        api.settings().catch(() => null),
      ]);
      return { sale, settings };
    },
    [id, revision],
  );
  const data = state.data;
  const receiptPayload = useMemo(
    () => (data ? { sale: data.sale, settings: data.settings } : null),
    [data],
  );
  const saleId = receiptPayload?.sale.id;
  const saleSyncStatus = receiptPayload?.sale.syncStatus;

  const recordReceiptAudit = useCallback(async (
    kind: "printed" | "exported",
    payload: { format: "PRINT" | "PDF" | "IMAGE"; filePath?: string },
  ) => {
    if (!saleId || saleSyncStatus === "PENDING" || saleSyncStatus === "CONFLICT") {
      return;
    }

    try {
      if (kind === "printed") {
        await api.recordReceiptPrinted(saleId, payload);
      } else {
        await api.recordReceiptExported(saleId, payload);
      }
    } catch {
      // Receipt actions must keep working offline; audit sync is best-effort.
    }
  }, [saleId, saleSyncStatus]);

  useEffect(() => {
    if (!receiptPayload || !bridge || automationRef.current === receiptPayload.sale.id) {
      return;
    }

    const activeBridge = bridge;
    automationRef.current = receiptPayload.sale.id;
    const settings = receiptPayload.settings;
    if (
      (!settings?.autoSaveReceiptPdf || !canExport) &&
      (!settings?.autoPrintReceipt || !canPrint)
    ) {
      return;
    }

    async function runAutomations() {
      if (!receiptPayload || !settings) return;
      const messages: string[] = [];
      if (settings.autoSaveReceiptPdf && canExport) {
        const result = await activeBridge.saveReceiptPdf(receiptPayload);
        if (result.success) {
          messages.push(`PDF saved${result.filePath ? ` to ${result.filePath}` : ""}.`);
          await recordReceiptAudit("exported", {
            format: "PDF",
            filePath: result.filePath,
          });
        }
      }
      if (settings.autoPrintReceipt && canPrint) {
        const result = await activeBridge.printReceipt(receiptPayload);
        if (result.success) {
          messages.push("Receipt sent to printer.");
          await recordReceiptAudit("printed", { format: "PRINT" });
        }
      }
      if (messages.length > 0) setActionMessage(messages.join(" "));
    }

    void runAutomations().catch((error) => {
      setActionMessage(
        error instanceof Error ? error.message : "Receipt automation failed.",
      );
    });
  }, [bridge, canExport, canPrint, receiptPayload, recordReceiptAudit]);

  if (state.loading && !state.data) {
    return <LoadingState label="Preparing receipt..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  if (!data) return null;
  const { sale, settings } = data;

  async function printBill() {
    if (!receiptPayload) return;
    setActionMessage("");
    setPrinting(true);
    try {
      if (bridge) {
        const result = await bridge.printReceipt(receiptPayload);
        setActionMessage(result.message ?? "Receipt sent to printer.");
        if (result.success) {
          await recordReceiptAudit("printed", { format: "PRINT" });
        }
      } else if (Platform.OS === "web" && typeof window !== "undefined") {
        window.print();
        setActionMessage("Use the browser print dialog to print or save as PDF.");
        await recordReceiptAudit("printed", { format: "PRINT" });
      } else {
        setActionMessage("Share/export fallback is available from the platform print dialog.");
      }
    } catch (caught) {
      setActionMessage(
        caught instanceof Error ? caught.message : "Receipt could not be printed.",
      );
    } finally {
      setPrinting(false);
    }
  }

  async function savePdf() {
    if (!receiptPayload) return;
    setActionMessage("");
    setSavingPdf(true);
    try {
      if (bridge) {
        const result = await bridge.saveReceiptPdf(receiptPayload);
        setActionMessage(
          result.filePath
            ? `PDF saved to ${result.filePath}`
            : (result.message ?? "Receipt PDF saved."),
        );
        if (result.success) {
          await recordReceiptAudit("exported", {
            format: "PDF",
            filePath: result.filePath,
          });
        }
      } else {
        setActionMessage("Use Print Bill and choose Save as PDF on this platform.");
      }
    } catch (caught) {
      setActionMessage(
        caught instanceof Error ? caught.message : "Receipt PDF could not be saved.",
      );
    } finally {
      setSavingPdf(false);
    }
  }

  async function saveImage() {
    if (!receiptPayload) return;
    setActionMessage("");
    setSavingImage(true);
    try {
      if (bridge) {
        const result = await bridge.saveReceiptImage(receiptPayload);
        setActionMessage(
          result.filePath
            ? `Image saved to ${result.filePath}`
            : (result.message ?? "Receipt image saved."),
        );
        if (result.success) {
          await recordReceiptAudit("exported", {
            format: "IMAGE",
            filePath: result.filePath,
          });
        }
      } else {
        setActionMessage("Image saving is available in the Electron desktop app.");
      }
    } catch (caught) {
      setActionMessage(
        caught instanceof Error
          ? caught.message
          : "Receipt image could not be saved.",
      );
    } finally {
      setSavingImage(false);
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
    >
      <PageHeader
        title={settings?.receiptTitle ?? "Receipt"}
        subtitle={`Receipt ${sale.receiptNumber}`}
      >
        {canPrint ? (
          <Button
            variant="secondary"
            icon="print-outline"
            loading={printing}
            onPress={() => void printBill()}
          >
            Print Bill
          </Button>
        ) : null}
        {canExport ? (
          <>
            <Button
              variant="secondary"
              icon="document-outline"
              loading={savingPdf}
              onPress={() => void savePdf()}
            >
              Save PDF
            </Button>
            <Button
              variant="secondary"
              icon="image-outline"
              loading={savingImage}
              onPress={() => void saveImage()}
            >
              Save image
            </Button>
          </>
        ) : null}
        <Button variant="secondary" onPress={() => router.replace("/pos")}>
          New sale
        </Button>
      </PageHeader>

      <View style={styles.receipt}>
        <View style={styles.receiptHeader}>
          <View>
            <Text style={styles.storeName}>
              {settings?.storeName ?? "Inventory OS"}
            </Text>
            <Text style={styles.receiptTitle}>
              {settings?.receiptTitle ?? "Sales Receipt"}
            </Text>
            <Text style={styles.softwareName}>
              {settings?.appDisplayName ?? "Inventory OS"}
            </Text>
            <Text style={styles.meta}>Receipt #{sale.receiptNumber}</Text>
            <Text style={styles.meta}>{formatDate(sale.paidAt)}</Text>
          </View>
          <StatusTag
            tone={
              sale.syncStatus === "PENDING"
                ? "warning"
                : sale.syncStatus === "CONFLICT"
                  ? "danger"
                  : "success"
            }
          >
            {sale.syncStatus === "PENDING"
              ? "Pending sync"
              : sale.syncStatus === "CONFLICT"
                ? "Sync conflict"
                : "Completed"}
          </StatusTag>
        </View>

        <View style={styles.items}>
          {sale.items.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              <View style={styles.itemCopy}>
                <Text style={styles.itemName}>{item.productName}</Text>
                <Text style={styles.meta}>
                  {formatQuantity(item.quantity)} x{" "}
                  {formatCurrency(item.unitPrice)}
                </Text>
              </View>
              <Text style={styles.itemTotal}>
                {formatCurrency(item.lineTotal)}
              </Text>
            </View>
          ))}
        </View>

        <View style={styles.totals}>
          <ReceiptTotal label="Subtotal" value={sale.subtotal} />
          <ReceiptTotal label="Discount" value={sale.discountTotal} />
          <ReceiptTotal label="Tax" value={sale.taxTotal} />
          <View style={styles.divider} />
          <ReceiptTotal label="Total" value={sale.total} strong />
        </View>

        <View style={styles.footer}>
          {sale.customer ? (
            <View style={styles.footerBlock}>
              <Text style={styles.meta}>Customer</Text>
              <Text style={styles.cashier}>{sale.customer.name}</Text>
              {sale.customer.phone ? (
                <Text style={styles.meta}>{sale.customer.phone}</Text>
              ) : null}
            </View>
          ) : null}
          <View style={styles.footerBlock}>
          <Text style={styles.meta}>Cashier</Text>
          <Text style={styles.cashier}>
            {sale.cashier?.name ?? "Current register"}
          </Text>
          </View>
          {sale.syncStatus === "PENDING" ? (
            <Text style={styles.pendingCopy}>
              This sale is stored on this device and will sync automatically.
            </Text>
          ) : null}
          {settings?.receiptFooterText ? (
            <Text style={styles.receiptFooter}>
              {settings.receiptFooterText}
            </Text>
          ) : null}
        </View>
      </View>
      {actionMessage ? (
        <Text style={styles.actionMessage}>{actionMessage}</Text>
      ) : null}
    </ScrollView>
  );
}

function ReceiptTotal({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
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
  content: {
    padding: spacing.xl,
    paddingBottom: spacing.xxxl,
    gap: spacing.xl,
  },
  receipt: {
    maxWidth: 760,
    width: "100%",
    alignSelf: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.xl,
    ...shadow,
  },
  receiptHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: spacing.lg,
  },
  storeName: { color: colors.text, fontSize: 24, fontWeight: "900" },
  receiptTitle: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 21,
    fontWeight: "800",
  },
  softwareName: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
  },
  meta: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  items: { gap: spacing.sm },
  itemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  itemCopy: { flex: 1, minWidth: 0 },
  itemName: { color: colors.text, fontSize: 15, fontWeight: "800" },
  itemTotal: { color: colors.text, fontSize: 15, fontWeight: "900" },
  totals: {
    borderRadius: radius.md,
    backgroundColor: colors.canvas,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  totalLabel: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  totalValue: { color: colors.text, fontSize: 13, fontWeight: "800" },
  totalStrong: { color: colors.text, fontSize: 20, fontWeight: "900" },
  divider: { height: 1, backgroundColor: colors.border },
  footer: { gap: 3 },
  footerBlock: { gap: 3 },
  cashier: { color: colors.text, fontSize: 15, fontWeight: "800" },
  pendingCopy: {
    marginTop: spacing.sm,
    color: colors.amber600,
    fontSize: 13,
    lineHeight: 20,
  },
  receiptFooter: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    color: colors.text,
    fontSize: 13,
    lineHeight: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  actionMessage: {
    maxWidth: 760,
    alignSelf: "center",
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
    textAlign: "center",
  },
  });
}
