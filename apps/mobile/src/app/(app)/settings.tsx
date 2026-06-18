import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import {
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { PageHeader } from "../../components/page-header";
import { Panel } from "../../components/panel";
import { SyncStatusPanel } from "../../components/sync-status-panel";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { SelectField } from "../../components/ui/select-field";
import { ErrorState, LoadingState } from "../../components/ui/screen-state";
import { StatusTag } from "../../components/ui/status-tag";
import { useAsyncData } from "../../hooks/use-async-data";
import { api } from "../../lib/api";
import { desktopBridge } from "../../lib/desktop";
import {
  initializeApiConfiguration,
  setApiBaseUrl as persistApiBaseUrl,
} from "../../lib/remote-api";
import { UNSYNCED_DATA_WARNING } from "../../lib/sync-safety";
import { useAuth } from "../../providers/auth-provider";
import { useAppSettings } from "../../providers/settings-provider";
import { useSync } from "../../providers/sync-provider";
import { useTheme } from "../../providers/theme-provider";
import type { AppSettings, AppSettingsPayload, ThemeMode } from "../../types/api";
import { formatDate } from "../../utils/format";

const currencyOptions = [
  { label: "US Dollar (USD)", value: "USD" },
  { label: "Pakistani Rupee (PKR)", value: "PKR" },
  { label: "Euro (EUR)", value: "EUR" },
  { label: "British Pound (GBP)", value: "GBP" },
  { label: "UAE Dirham (AED)", value: "AED" },
  { label: "Saudi Riyal (SAR)", value: "SAR" },
];

const themeOptions: { label: string; value: ThemeMode }[] = [
  { label: "Follow system", value: "SYSTEM" },
  { label: "Light mode", value: "LIGHT" },
  { label: "Dark mode", value: "DARK" },
];

export default function SettingsScreen() {
  const { width } = useWindowDimensions();
  const { session } = useAuth();
  const { online, revision } = useSync();
  const settingsContext = useAppSettings();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const compact = width < 820;
  const canEdit = Boolean(session?.user.permissions.includes("settings.manage"));
  const state = useAsyncData<AppSettings>(() => api.settings(), [revision]);
  const [appDisplayName, setAppDisplayName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [expiryAlertDays, setExpiryAlertDays] = useState("30");
  const [receiptTitle, setReceiptTitle] = useState("");
  const [receiptFooterText, setReceiptFooterText] = useState("");
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(false);
  const [autoSaveReceiptPdf, setAutoSaveReceiptPdf] = useState(false);
  const [receiptPrinterName, setReceiptPrinterName] = useState("");
  const [themeMode, setThemeMode] = useState<ThemeMode>("SYSTEM");
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState("");
  const [backupMessage, setBackupMessage] = useState("");
  const [backupPreview, setBackupPreview] = useState("");
  const [exporting, setExporting] = useState(false);
  const [serverUrl, setServerUrl] = useState("");
  const [serverMessage, setServerMessage] = useState("");
  const [serverTone, setServerTone] = useState<"success" | "warning">(
    "warning",
  );
  const [savingServer, setSavingServer] = useState(false);

  useEffect(() => {
    if (!state.data) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Keep form fields in sync with the latest remote or cached settings snapshot.
    setAppDisplayName(state.data.appDisplayName);
    setStoreName(state.data.storeName);
    setCurrency(state.data.currency);
    setExpiryAlertDays(String(state.data.expiryAlertDays));
    setReceiptTitle(state.data.receiptTitle);
    setReceiptFooterText(state.data.receiptFooterText);
    setAutoPrintReceipt(state.data.autoPrintReceipt);
    setAutoSaveReceiptPdf(state.data.autoSaveReceiptPdf);
    setReceiptPrinterName(state.data.receiptPrinterName ?? "");
    setThemeMode(state.data.themeMode);
  }, [state.data]);

  useEffect(() => {
    let cancelled = false;
    void initializeApiConfiguration().then((config) => {
      if (cancelled) return;
      setServerUrl(config.apiBaseUrl ?? "");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!canEdit) {
    return <Redirect href="/dashboard" />;
  }

  if (state.loading && !state.data) {
    return <LoadingState label="Opening store settings..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const settings = state.data!;

  async function saveSettings() {
    setSaveMessage("");
    const days = Number(expiryAlertDays);

    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setSaveMessage("Expiry alert days must be a whole number from 1 to 365.");
      return;
    }

    const payload: AppSettingsPayload = {
      appDisplayName: appDisplayName.trim(),
      storeName: storeName.trim(),
      currency: currency.trim().toUpperCase(),
      expiryAlertDays: days,
      receiptTitle: receiptTitle.trim(),
      receiptFooterText: receiptFooterText.trim(),
      autoPrintReceipt,
      autoSaveReceiptPdf,
      receiptPrinterName: receiptPrinterName.trim(),
      themeMode,
    };

    setSaving(true);
    try {
      const updated = await settingsContext.updateSettings(payload);
      await settingsContext.reload();
      await state.reload();
      setAppDisplayName(updated.appDisplayName);
      setStoreName(updated.storeName);
      setCurrency(updated.currency);
      setExpiryAlertDays(String(updated.expiryAlertDays));
      setReceiptTitle(updated.receiptTitle);
      setReceiptFooterText(updated.receiptFooterText);
      setAutoPrintReceipt(updated.autoPrintReceipt);
      setAutoSaveReceiptPdf(updated.autoSaveReceiptPdf);
      setReceiptPrinterName(updated.receiptPrinterName ?? "");
      setThemeMode(updated.themeMode);
      setSaveMessage("Settings saved and cached on this device.");
    } catch (caught) {
      setSaveMessage(
        caught instanceof Error ? caught.message : "Settings could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function exportBackup() {
    setBackupMessage("");
    setBackupPreview("");
    setExporting(true);
    try {
      const json = await api.exportBackup();
      const filename = `inventory-os-backup-${new Date()
        .toISOString()
        .slice(0, 10)}.json`;
      await saveExportFile(filename, prettyJson(json), settings.storeName);
      setBackupPreview(prettyJson(json).slice(0, 2200));
      setBackupMessage(`Saved ${filename}`);
    } catch (caught) {
      setBackupMessage(
        caught instanceof Error ? caught.message : "Backup export failed.",
      );
    } finally {
      setExporting(false);
    }
  }

  async function exportCsv(
    kind: "products" | "sales" | "customers",
    loader: () => Promise<string>,
  ) {
    setBackupMessage("");
    setBackupPreview("");
    setExporting(true);
    try {
      const csv = await loader();
      const filename = `inventory-os-${kind}-${new Date()
        .toISOString()
        .slice(0, 10)}.csv`;
      await saveExportFile(filename, csv, settings.storeName);
      setBackupPreview(csv.slice(0, 2200));
      setBackupMessage(`Saved ${filename}`);
    } catch (caught) {
      setBackupMessage(
        caught instanceof Error ? caught.message : "CSV export failed.",
      );
    } finally {
      setExporting(false);
    }
  }

  async function testServerConnection() {
    setServerMessage("");
    setSavingServer(true);
    try {
      const result = await probeServerConnection(serverUrl);
      setServerTone(result.ok ? "success" : "warning");
      setServerMessage(result.message);
    } catch (caught) {
      setServerTone("warning");
      setServerMessage(
        caught instanceof Error
          ? caught.message
          : "Cannot connect. Check the URL or your internet.",
      );
    } finally {
      setSavingServer(false);
    }
  }

  async function saveServerConnection() {
    setServerMessage("");
    setSavingServer(true);
    try {
      const config = await persistApiBaseUrl(serverUrl);
      setServerUrl(config.apiBaseUrl ?? "");
      const result = await probeServerConnection(config.apiBaseUrl ?? "");
      setServerTone(result.ok ? "success" : "warning");
      setServerMessage(
        result.ok
          ? "Server URL saved on this device. Connected! Server is online."
          : `Server URL saved, but unreachable: ${result.message}`,
      );
    } catch (caught) {
      setServerTone("warning");
      setServerMessage(
        caught instanceof Error
          ? caught.message
          : "Server URL could not be saved.",
      );
    } finally {
      setSavingServer(false);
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
        title="Settings"
        subtitle="Store identity, receipts, alerts, theme preference, and backup."
      >
        <View style={styles.headerTags}>
          <StatusTag tone={online ? "success" : "warning"}>
            {online ? "Online" : "Offline cache"}
          </StatusTag>
          <StatusTag tone={canEdit ? "success" : "neutral"}>
            {canEdit ? "Admin controls" : "View only"}
          </StatusTag>
        </View>
      </PageHeader>

      <SyncStatusPanel />

      <View style={[styles.columns, compact ? styles.columnsCompact : null]}>
        <View style={styles.primaryColumn}>
          <Panel title="Store profile" subtitle="Shown across receipts and reports">
            <View style={styles.formGrid}>
              <View style={styles.formField}>
                <Field
                  label="App/software display name"
                  placeholder="Inventory OS"
                  value={appDisplayName}
                  editable={canEdit}
                  onChangeText={setAppDisplayName}
                />
              </View>
              <View style={styles.formField}>
                <Field
                  label="Store name"
                  placeholder="Your shop name"
                  value={storeName}
                  editable={canEdit}
                  onChangeText={setStoreName}
                />
              </View>
              <View style={styles.formField}>
                <SelectField
                  label="Currency"
                  placeholder="Select currency"
                  value={currency}
                  options={currencyOptions}
                  disabled={!canEdit}
                  onChange={setCurrency}
                />
              </View>
            </View>
          </Panel>

          <Panel
            title="Expiry, receipt, and print rules"
            subtitle="Small defaults that keep daily checkout consistent"
          >
            <View style={styles.formGrid}>
              <View style={styles.formField}>
                <Field
                  label="Expiry alert warning days"
                  placeholder="30"
                  keyboardType="number-pad"
                  value={expiryAlertDays}
                  editable={canEdit}
                  onChangeText={setExpiryAlertDays}
                />
              </View>
              <View style={styles.formField}>
                <SelectField
                  label="Theme mode"
                  placeholder="Select theme"
                  value={themeMode}
                  options={themeOptions}
                  disabled={!canEdit}
                  onChange={(value) => setThemeMode(value as ThemeMode)}
                />
              </View>
              <View style={styles.formField}>
                <Field
                  label="Receipt title"
                  placeholder="Sales Receipt"
                  value={receiptTitle}
                  editable={canEdit}
                  onChangeText={setReceiptTitle}
                />
              </View>
              <View style={styles.formField}>
                <Field
                  label="Receipt printer name"
                  placeholder="Optional Windows printer name"
                  value={receiptPrinterName}
                  editable={canEdit}
                  onChangeText={setReceiptPrinterName}
                />
              </View>
            </View>
            <View style={styles.toggleGroup}>
              <SettingSwitch
                label="Auto-print bill after sale"
                helper="Desktop uses the configured Windows printer when possible."
                value={autoPrintReceipt}
                disabled={!canEdit}
                onValueChange={setAutoPrintReceipt}
              />
              <SettingSwitch
                label="Auto-save receipt PDF"
                helper="Desktop saves PDFs into the local receipts folder."
                value={autoSaveReceiptPdf}
                disabled={!canEdit}
                onValueChange={setAutoSaveReceiptPdf}
              />
            </View>
            <View style={styles.footerField}>
              <Field
                label="Receipt footer text"
                placeholder="Thank you for shopping with us."
                value={receiptFooterText}
                editable={canEdit}
                multiline
                onChangeText={setReceiptFooterText}
                style={styles.multilineInput}
              />
            </View>
          </Panel>

          <View style={styles.actionsCard}>
            <View style={styles.actionsCopy}>
              <Text style={styles.actionsTitle}>Save settings</Text>
              <Text style={styles.actionsMeta}>
                Updates are server-synced and cached locally for offline use.
              </Text>
            </View>
            <Button
              icon="save-outline"
              loading={saving}
              disabled={!canEdit}
              onPress={() => void saveSettings()}
            >
              Save changes
            </Button>
          </View>
          {saveMessage ? (
            <Text
              style={[
                styles.message,
                saveMessage.includes("saved")
                  ? styles.messageSuccess
                  : styles.messageWarning,
              ]}
            >
              {saveMessage}
            </Text>
          ) : null}
        </View>

        <View style={styles.secondaryColumn}>
          <Panel
            title="Server connection"
            subtitle="Change the API URL saved on this device"
          >
            <View style={styles.backupBox}>
              <Field
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                label="API server URL"
                placeholder="https://api.example.com/api/v1"
                value={serverUrl}
                onChangeText={setServerUrl}
              />
              <View style={styles.exportActions}>
                <Button
                  icon="pulse-outline"
                  variant="secondary"
                  loading={savingServer}
                  onPress={() => void testServerConnection()}
                >
                  Test connection
                </Button>
                <Button
                  icon="save-outline"
                  variant="secondary"
                  loading={savingServer}
                  onPress={() => void saveServerConnection()}
                >
                  Save server
                </Button>
              </View>
              {serverMessage ? (
                <Text
                  style={[
                    styles.message,
                    serverTone === "success"
                      ? styles.messageSuccess
                      : styles.messageWarning,
                  ]}
                >
                  {serverMessage}
                </Text>
              ) : null}
            </View>
          </Panel>

          <Panel title="Current cache" subtitle="Last settings snapshot">
            <View style={styles.summaryList}>
              <SummaryLine label="Store" value={settings.storeName} />
              <SummaryLine label="App name" value={settings.appDisplayName} />
              <SummaryLine label="Currency" value={settings.currency} />
              <SummaryLine
                label="Expiry warning"
                value={`${settings.expiryAlertDays} days`}
              />
              <SummaryLine label="Theme" value={settings.themeMode} />
              <SummaryLine
                label="Auto PDF"
                value={settings.autoSaveReceiptPdf ? "On" : "Off"}
              />
              <SummaryLine
                label="Updated"
                value={settings.updatedAt ? formatDate(settings.updatedAt) : "Default"}
              />
            </View>
          </Panel>

          <Panel
            title="Backup / export data"
            subtitle="Download a JSON snapshot for safekeeping"
          >
            <View style={styles.backupBox}>
              <Text style={styles.backupCopy}>
                Backup includes products, batches, categories, suppliers,
                customers, sales, stock movements, and settings. Login secrets
                are excluded. {UNSYNCED_DATA_WARNING}
              </Text>
              <View style={styles.exportActions}>
                <Button
                  icon="download-outline"
                  variant="secondary"
                  loading={exporting}
                  disabled={!canEdit}
                  onPress={() => void exportCsv("products", api.exportProductsCsv)}
                >
                  Products CSV
                </Button>
                <Button
                  icon="download-outline"
                  variant="secondary"
                  loading={exporting}
                  disabled={!canEdit}
                  onPress={() => void exportCsv("sales", api.exportSalesCsv)}
                >
                  Sales CSV
                </Button>
                <Button
                  icon="download-outline"
                  variant="secondary"
                  loading={exporting}
                  disabled={!canEdit}
                  onPress={() => void exportCsv("customers", api.exportCustomersCsv)}
                >
                  Customers CSV
                </Button>
                <Button
                  icon="archive-outline"
                  variant="secondary"
                  loading={exporting}
                  disabled={!canEdit}
                  onPress={() => void exportBackup()}
                >
                  Full backup JSON
                </Button>
              </View>
              {!canEdit ? (
                <Text style={styles.helpText}>
                  Only admins can export full store backups.
                </Text>
              ) : null}
              {backupMessage ? (
                <Text style={styles.message}>{backupMessage}</Text>
              ) : null}
              {backupPreview ? (
                <Text style={styles.backupPreview}>{backupPreview}</Text>
              ) : null}
            </View>
          </Panel>
        </View>
      </View>
    </ScrollView>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);

  return (
    <View style={styles.summaryLine}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue}>{value}</Text>
    </View>
  );
}

function SettingSwitch({
  label,
  helper,
  value,
  disabled,
  onValueChange,
}: {
  label: string;
  helper: string;
  value: boolean;
  disabled: boolean;
  onValueChange(value: boolean): void;
}) {
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);

  return (
    <View style={styles.switchRow}>
      <View style={styles.switchCopy}>
        <Text style={styles.switchTitle}>{label}</Text>
        <Text style={styles.switchHelper}>{helper}</Text>
      </View>
      <Switch
        disabled={disabled}
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: colors.borderStrong, true: colors.blue600 }}
        thumbColor={colors.white}
      />
    </View>
  );
}

async function saveExportFile(
  filename: string,
  contents: string,
  storeName: string,
): Promise<void> {
  const bridge = desktopBridge();
  if (bridge) {
    const result = await bridge.saveBackupFile({
      filename,
      contents,
      storeName,
    });
    if (!result.success) {
      throw new Error(result.message ?? "The backup file could not be saved.");
    }
    return;
  }

  downloadText(contents, filename);
}

function downloadText(contents: string, filename: string): boolean {
  if (Platform.OS !== "web" || typeof document === "undefined") {
    return false;
  }

  const type = filename.endsWith(".csv")
    ? "text/csv;charset=utf-8"
    : "application/json;charset=utf-8";
  const blob = new Blob([contents], { type });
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

function prettyJson(json: string): string {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}

async function probeServerConnection(
  value: string,
): Promise<{ ok: boolean; message: string }> {
  const normalized = normalizeSettingsApiBaseUrl(value);
  if (!normalized) {
    return {
      ok: false,
      message: "Cannot connect. Check the URL or your internet.",
    };
  }

  const desktop = desktopBridge();
  if (desktop) {
    return desktop.checkApiHealth(normalized);
  }

  try {
    const response = await fetch(`${normalized}/health`);
    if (!response.ok) {
      return {
        ok: false,
        message: `Server returned HTTP ${response.status}.`,
      };
    }
    const body = (await response.json()) as {
      status?: string;
      service?: string;
    };
    const ok = body.status === "ok" && body.service === "inventory-os-api";
    return {
      ok,
      message: ok
        ? "Connected! Server is online."
        : "Server responded, but it is not an Inventory OS API.",
    };
  } catch {
    return {
      ok: false,
      message: "Cannot connect. Check the URL or your internet.",
    };
  }
}

function normalizeSettingsApiBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/\/api\/v\d+$/i.test(trimmed)) return trimmed;
  return `${trimmed}/api/v1`;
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
  headerTags: { flexDirection: "row", gap: spacing.sm, flexWrap: "wrap" },
  columns: { flexDirection: "row", gap: spacing.lg, alignItems: "flex-start" },
  columnsCompact: { flexDirection: "column" },
  primaryColumn: { flex: 1.25, minWidth: 0, gap: spacing.lg },
  secondaryColumn: { flex: 0.8, minWidth: 0, gap: spacing.lg },
  formGrid: {
    padding: spacing.lg,
    flexDirection: "row",
    gap: spacing.md,
    flexWrap: "wrap",
  },
  formField: { minWidth: 220, flex: 1 },
  footerField: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  multilineInput: {
    minHeight: 88,
    textAlignVertical: "top",
    paddingVertical: spacing.sm,
  },
  actionsCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.lg,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    ...shadow,
  },
  actionsCopy: { flex: 1, minWidth: 0, gap: 4 },
  actionsTitle: { color: colors.text, fontSize: 16, fontWeight: "900" },
  actionsMeta: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  message: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 18,
  },
  messageSuccess: { color: colors.green600 },
  messageWarning: { color: colors.amber600 },
  summaryList: { padding: spacing.lg, gap: spacing.md },
  toggleGroup: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  switchRow: {
    minHeight: 62,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  switchCopy: { flex: 1, minWidth: 0, gap: 3 },
  switchTitle: { color: colors.text, fontSize: 13, fontWeight: "900" },
  switchHelper: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
  summaryLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: spacing.sm,
  },
  summaryLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  summaryValue: {
    color: colors.text,
    fontSize: 13,
    fontWeight: "900",
    textAlign: "right",
    flex: 1,
  },
  backupBox: { padding: spacing.lg, gap: spacing.md },
  backupCopy: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  exportActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  helpText: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  backupPreview: {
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
