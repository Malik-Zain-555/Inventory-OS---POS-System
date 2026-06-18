import { Redirect } from "expo-router";
import { useMemo, useState } from "react";
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { MetricCard } from "../../components/metric-card";
import { PageHeader } from "../../components/page-header";
import { Panel } from "../../components/panel";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { SelectField } from "../../components/ui/select-field";
import { ErrorState, LoadingState } from "../../components/ui/screen-state";
import { StatusTag } from "../../components/ui/status-tag";
import { useAsyncData } from "../../hooks/use-async-data";
import { api } from "../../lib/api";
import { useAuth } from "../../providers/auth-provider";
import { useSync } from "../../providers/sync-provider";
import { useTheme } from "../../providers/theme-provider";
import type {
  ExpiringReport,
  LowStockReportItem,
  PeriodSalesReport,
  ReportExportType,
  ReportFilters,
  ReportSummary,
  TopProductsReport,
} from "../../types/api";
import {
  formatCurrency,
  formatDate,
  formatQuantity,
} from "../../utils/format";

type ReportsData = {
  summary: ReportSummary;
  daily: PeriodSalesReport;
  monthly: PeriodSalesReport;
  lowStock: LowStockReportItem[];
  expiring: ExpiringReport;
  topProducts: TopProductsReport;
};

const exportOptions: { label: string; value: ReportExportType }[] = [
  { label: "Summary", value: "summary" },
  { label: "Daily sales", value: "daily-sales" },
  { label: "Monthly sales", value: "monthly-sales" },
  { label: "Low stock", value: "low-stock" },
  { label: "Expiring soon", value: "expiring" },
  { label: "Top products", value: "top-products" },
];

function todayDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function monthStartDate(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
    .toISOString()
    .slice(0, 10);
}

export default function ReportsScreen() {
  const { width } = useWindowDimensions();
  const { session } = useAuth();
  const { revision } = useSync();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const compact = width < 860;
  const [draftFrom, setDraftFrom] = useState(monthStartDate);
  const [draftTo, setDraftTo] = useState(todayDate);
  const [filters, setFilters] = useState<ReportFilters>(() => ({
    from: monthStartDate(),
    to: todayDate(),
    days: 30,
    limit: 10,
  }));
  const [exportType, setExportType] = useState<ReportExportType>("summary");
  const [csvPreview, setCsvPreview] = useState("");
  const [exportMessage, setExportMessage] = useState("");
  const [exporting, setExporting] = useState(false);

  const canViewReports = Boolean(session?.user.permissions.includes("reports.view"));
  const state = useAsyncData<ReportsData>(
    async () => {
      const reportFilters = {
        ...filters,
        days: 30,
        limit: 10,
      };
      const [
        summary,
        daily,
        monthly,
        lowStock,
        expiring,
        topProducts,
      ] = await Promise.all([
        api.reportSummary(reportFilters),
        api.dailySalesReport(reportFilters),
        api.monthlySalesReport(reportFilters),
        api.lowStockReport(),
        api.expiringReport({ days: 30 }),
        api.topProductsReport(reportFilters),
      ]);

      return {
        summary,
        daily,
        monthly,
        lowStock,
        expiring,
        topProducts,
      };
    },
    [filters, revision],
  );

  const maxDailySales = useMemo(() => {
    const values = state.data?.daily.items.map((item) => Number(item.netSales));
    return Math.max(...(values ?? [0]), 1);
  }, [state.data?.daily.items]);

  if (!canViewReports) {
    return <Redirect href="/dashboard" />;
  }

  if (state.loading && !state.data) {
    return <LoadingState label="Building reports..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const data = state.data!;

  function applyFilters() {
    setCsvPreview("");
    setExportMessage("");
    setFilters((current) => ({
      ...current,
      from: draftFrom.trim() || undefined,
      to: draftTo.trim() || undefined,
    }));
  }

  async function exportCsv() {
    setExporting(true);
    setExportMessage("");
    try {
      const csv = await api.exportReportCsv(exportType, filters);
      const filename = `inventory-os-${exportType}-${todayDate()}.csv`;
      const downloaded = downloadCsv(csv, filename);
      setCsvPreview(csv.slice(0, 1800));
      setExportMessage(
        downloaded
          ? `Downloaded ${filename}`
          : `Generated ${filename}. Preview is shown below.`,
      );
    } catch (caught) {
      setExportMessage(
        caught instanceof Error ? caught.message : "CSV export failed.",
      );
    } finally {
      setExporting(false);
    }
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        compact ? styles.contentCompact : null,
      ]}
      refreshControl={
        <RefreshControl
          refreshing={state.refreshing}
          onRefresh={state.reload}
          tintColor={colors.blue600}
        />
      }
    >
      <PageHeader
        title="Reports"
        subtitle="Sales, stock health, expiry risk, and profit estimates."
      />

      <View style={styles.filters}>
        <View style={styles.filterField}>
          <Field
            label="From"
            placeholder="YYYY-MM-DD"
            value={draftFrom}
            onChangeText={setDraftFrom}
          />
        </View>
        <View style={styles.filterField}>
          <Field
            label="To"
            placeholder="YYYY-MM-DD"
            value={draftTo}
            onChangeText={setDraftTo}
          />
        </View>
        <Button variant="secondary" onPress={applyFilters}>
          Apply filters
        </Button>
      </View>

      <View style={styles.metrics}>
        <MetricCard
          label="Net sales"
          value={formatCurrency(data.summary.totals.netSales)}
          helper={`${data.summary.totals.saleCount} sales in range`}
          icon="card-outline"
          tone="green"
        />
        <MetricCard
          label="Profit estimate"
          value={formatCurrency(data.summary.totals.profitEstimate)}
          helper="Sale value less estimated purchase cost"
          icon="analytics-outline"
          tone="blue"
        />
        <MetricCard
          label="Low stock"
          value={String(data.summary.lowStockCount)}
          helper="Products at or below minimum"
          icon="trending-down-outline"
          tone={data.summary.lowStockCount ? "amber" : "green"}
        />
        <MetricCard
          label="Expiring soon"
          value={String(data.expiring.items.length)}
          helper="Batches within 30 days"
          icon="time-outline"
          tone={data.expiring.items.length ? "red" : "green"}
        />
      </View>

      <View style={[styles.columns, compact ? styles.columnsCompact : null]}>
        <View style={styles.primaryColumn}>
          <Panel
            title="Daily sales"
            subtitle={`${data.daily.range.from} to ${data.daily.range.to}`}
          >
            {data.daily.items.map((item) => (
              <View key={item.date} style={styles.barRow}>
                <View style={styles.barLabel}>
                  <Text style={styles.rowTitle}>
                    {formatDate(item.date)}
                  </Text>
                  <Text style={styles.rowMeta}>
                    {item.saleCount} sale{item.saleCount === 1 ? "" : "s"} ·{" "}
                    {formatCurrency(item.profitEstimate)} profit
                  </Text>
                </View>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${Math.min(
                          (Number(item.netSales) / maxDailySales) * 100,
                          100,
                        )}%`,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.rowValue}>
                  {formatCurrency(item.netSales)}
                </Text>
              </View>
            ))}
          </Panel>
        </View>

        <View style={styles.secondaryColumn}>
          <Panel
            title="Top selling products"
            subtitle="Ranked by quantity sold"
          >
            {data.topProducts.items.length === 0 ? (
              <EmptyReportLine message="No product sales in this range." />
            ) : (
              data.topProducts.items.map((item, index) => (
                <View key={item.productId} style={styles.rankRow}>
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankText}>{index + 1}</Text>
                  </View>
                  <View style={styles.rankCopy}>
                    <Text style={styles.rowTitle}>{item.productName}</Text>
                    <Text style={styles.rowMeta}>
                      {formatQuantity(item.quantitySold)} sold ·{" "}
                      {formatCurrency(item.profitEstimate)} profit
                    </Text>
                  </View>
                  <Text style={styles.rowValue}>
                    {formatCurrency(item.revenue)}
                  </Text>
                </View>
              ))
            )}
          </Panel>
        </View>
      </View>

      <View style={[styles.columns, compact ? styles.columnsCompact : null]}>
        <View style={styles.secondaryColumn}>
          <Panel title="Monthly sales" subtitle="Longer trend">
            {data.monthly.items.map((item) => (
              <View key={item.month} style={styles.compactRow}>
                <View>
                  <Text style={styles.rowTitle}>{item.month}</Text>
                  <Text style={styles.rowMeta}>
                    {item.saleCount} sale{item.saleCount === 1 ? "" : "s"} ·{" "}
                    {formatCurrency(item.averageSale)} average
                  </Text>
                </View>
                <Text style={styles.rowValue}>
                  {formatCurrency(item.netSales)}
                </Text>
              </View>
            ))}
          </Panel>
        </View>

        <View style={styles.secondaryColumn}>
          <Panel title="Low stock report" subtitle="Reorder candidates">
            {data.lowStock.length === 0 ? (
              <EmptyReportLine message="Stock levels look healthy." />
            ) : (
              data.lowStock.slice(0, 6).map((item) => (
                <View key={item.id} style={styles.compactRow}>
                  <View style={styles.rowCopy}>
                    <Text style={styles.rowTitle}>{item.name}</Text>
                    <Text style={styles.rowMeta}>
                      {formatQuantity(item.stockQuantity)} on hand · minimum{" "}
                      {formatQuantity(item.minimumStock)}
                    </Text>
                  </View>
                  <StatusTag tone="warning">{`Gap ${formatQuantity(
                    item.reorderGap,
                  )}`}</StatusTag>
                </View>
              ))
            )}
          </Panel>
        </View>
      </View>

      <Panel title="Expiring soon" subtitle="Batches within the next 30 days">
        {data.expiring.items.length === 0 ? (
          <EmptyReportLine message="No tracked batches are expiring soon." />
        ) : (
          data.expiring.items.slice(0, 8).map((item) => (
            <View key={item.id} style={styles.expiryRow}>
              <View style={styles.expiryDate}>
                <Text style={styles.expiryDay}>
                  {item.expiryDate
                    ? new Date(item.expiryDate).getUTCDate()
                    : "--"}
                </Text>
              </View>
              <View style={styles.rowCopy}>
                <Text style={styles.rowTitle}>{item.productName}</Text>
                <Text style={styles.rowMeta}>
                  {formatDate(item.expiryDate)} ·{" "}
                  {formatQuantity(item.quantityOnHand)} units ·{" "}
                  {item.supplierName ?? "No supplier"}
                </Text>
              </View>
              <Text style={styles.rowValue}>
                {formatCurrency(item.estimatedCostAtRisk)}
              </Text>
            </View>
          ))
        )}
      </Panel>

      <Panel title="Export report as CSV" subtitle="Use current date filters">
        <View style={styles.exportBox}>
          <View style={styles.exportSelect}>
            <SelectField
              label="Report"
              placeholder="Select report"
              value={exportType}
              options={exportOptions}
              onChange={(value) => setExportType(value as ReportExportType)}
            />
          </View>
          <Button
            icon="download-outline"
            loading={exporting}
            onPress={() => void exportCsv()}
          >
            Generate CSV
          </Button>
        </View>
        {exportMessage ? (
          <Text style={styles.exportMessage}>{exportMessage}</Text>
        ) : null}
        {csvPreview ? <Text style={styles.csvPreview}>{csvPreview}</Text> : null}
      </Panel>
    </ScrollView>
  );
}

function EmptyReportLine({ message }: { message: string }) {
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);

  return (
    <View style={styles.emptyLine}>
      <Text style={styles.emptyText}>{message}</Text>
    </View>
  );
}

function downloadCsv(csv: string, filename: string): boolean {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return false;
  }

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
  return true;
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
  shadow: ReturnType<typeof useTheme>["shadow"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: 56 },
  contentCompact: { padding: spacing.lg },
  filters: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    flexDirection: "row",
    alignItems: "flex-end",
    flexWrap: "wrap",
    gap: spacing.md,
    ...shadow,
  },
  filterField: { minWidth: 180, flex: 1 },
  metrics: { flexDirection: "row", flexWrap: "wrap", gap: spacing.md },
  columns: { flexDirection: "row", gap: spacing.lg, alignItems: "flex-start" },
  columnsCompact: { flexDirection: "column" },
  primaryColumn: { flex: 1.2, minWidth: 0 },
  secondaryColumn: { flex: 1, minWidth: 0 },
  barRow: {
    minHeight: 74,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  barLabel: { width: 170, gap: 4 },
  barTrack: {
    flex: 1,
    height: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.blue50,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    borderRadius: radius.pill,
    backgroundColor: colors.blue600,
  },
  rankRow: {
    minHeight: 76,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  rankBadge: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.navy900,
    alignItems: "center",
    justifyContent: "center",
  },
  rankText: { color: colors.white, fontSize: 14, fontWeight: "900" },
  rankCopy: { flex: 1, minWidth: 0, gap: 4 },
  compactRow: {
    minHeight: 68,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  expiryRow: {
    minHeight: 76,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  expiryDate: {
    width: 42,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.red100,
    alignItems: "center",
    justifyContent: "center",
  },
  expiryDay: { color: colors.red600, fontSize: 17, fontWeight: "900" },
  rowCopy: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: { color: colors.text, fontSize: 13, fontWeight: "800" },
  rowMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  rowValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "900",
    textAlign: "right",
  },
  emptyLine: { minHeight: 130, justifyContent: "center", padding: spacing.xl },
  emptyText: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  exportBox: {
    padding: spacing.lg,
    flexDirection: "row",
    alignItems: "flex-end",
    flexWrap: "wrap",
    gap: spacing.md,
  },
  exportSelect: { minWidth: 240, flex: 1 },
  exportMessage: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    color: colors.textMuted,
    fontSize: 12,
  },
  csvPreview: {
    margin: spacing.lg,
    marginTop: 0,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.navy950,
    color: colors.white,
    fontSize: 11,
    lineHeight: 17,
    fontFamily: Platform.select({ web: "monospace", default: undefined }),
  },
  });
}
