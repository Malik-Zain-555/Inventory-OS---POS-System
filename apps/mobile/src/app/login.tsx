import { Link, Redirect, type Href } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { BrandMark } from "../components/brand-mark";
import { Button } from "../components/ui/button";
import { Field } from "../components/ui/field";
import { ApiError } from "../lib/api";
import { desktopBridge } from "../lib/desktop";
import {
  getApiBaseUrl,
  initializeApiConfiguration,
  setApiBaseUrl as persistApiBaseUrl,
  type ApiConfiguration,
} from "../lib/remote-api";
import { useAuth } from "../providers/auth-provider";
import { useTheme } from "../providers/theme-provider";

export default function LoginScreen() {
  const { width } = useWindowDimensions();
  const { login, loading, session } = useAuth();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [apiBaseUrl, setApiBaseUrl] = useState("");
  const [apiConfig, setApiConfig] = useState<ApiConfiguration | null>(null);
  const [serverPanelVisible, setServerPanelVisible] = useState(false);
  const [serverHelpVisible, setServerHelpVisible] = useState(false);
  const [checkingApi, setCheckingApi] = useState(false);
  const [connectionMessage, setConnectionMessage] = useState("");
  const [connectionTone, setConnectionTone] = useState<"good" | "warning">(
    "warning",
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const checkApiConnection = useCallback(async (url?: string) => {
    const targetUrl = normalizeLoginApiBaseUrl(url ?? getApiBaseUrl() ?? "");
    setCheckingApi(true);
    try {
      if (!targetUrl.trim()) {
        setConnectionTone("warning");
        setConnectionMessage(
          "Server connection required for first login. Configure the Inventory OS API URL.",
        );
        return;
      }

      const desktop = desktopBridge();
      if (desktop) {
        const result = await desktop.checkApiHealth(targetUrl);
        setConnectionTone(result.ok ? "good" : "warning");
        setConnectionMessage(result.message);
        return;
      }

      const response = await fetch(`${targetUrl}/health`);
      if (!response.ok) {
        throw new Error(`Server returned HTTP ${response.status}.`);
      }
      const body = (await response.json()) as {
        status?: string;
        service?: string;
      };
      if (body.status !== "ok" || body.service !== "inventory-os-api") {
        throw new Error("Server responded, but it is not an Inventory OS API.");
      }
      setConnectionTone("good");
      setConnectionMessage("Connected! Server is online.");
    } catch (caught) {
      setConnectionTone("warning");
      setConnectionMessage(
        caught instanceof ApiError && caught.code === "API_URL_NOT_CONFIGURED"
          ? caught.message
          : "API is unreachable. If this device has a previous login, Inventory OS can open in offline mode using local SQLite cache. Server connection required for first login.",
      );
    } finally {
      setCheckingApi(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadConfig() {
      const config = await initializeApiConfiguration();
      if (cancelled) return;
      setApiConfig(config);
      setApiBaseUrl(config.apiBaseUrl ?? "");
      setServerPanelVisible(
        !config.apiBaseUrl ||
          config.source === "missing" ||
          isPlaceholderApiUrl(config.apiBaseUrl),
      );
      await checkApiConnection(config.apiBaseUrl ?? "");
    }

    void loadConfig();
    return () => {
      cancelled = true;
    };
  }, [checkApiConnection]);

  if (!loading && session) {
    return <Redirect href="/dashboard" />;
  }

  const compact = width < 760;
  const needsFirstLaunchSetup =
    !apiConfig?.apiBaseUrl ||
    apiConfig.source === "missing" ||
    isPlaceholderApiUrl(apiConfig.apiBaseUrl);
  const showServerBox = needsFirstLaunchSetup || serverPanelVisible;
  const canSubmit = Boolean(apiBaseUrl.trim());

  async function saveApiBaseUrl() {
    setError("");
    const config = await persistApiBaseUrl(apiBaseUrl);
    setApiConfig(config);
    setApiBaseUrl(config.apiBaseUrl ?? "");
    await checkApiConnection(config.apiBaseUrl ?? "");
    if (config.apiBaseUrl && !isPlaceholderApiUrl(config.apiBaseUrl)) {
      setServerPanelVisible(false);
    }
  }

  async function testApiBaseUrl() {
    setError("");
    await checkApiConnection(apiBaseUrl);
  }

  async function openDesktopConfig() {
    await desktopBridge()?.showApiConfigFile();
  }

  async function submit() {
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      await login(email.trim(), password);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.message
          : "Unable to reach Inventory OS. Check the API connection.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.root}
      >
        {compact ? null : (
          <View style={styles.story}>
            <View>
              <BrandMark inverted />
              <Text style={styles.storyTitle}>Know what is on every shelf.</Text>
              <Text style={styles.storyCopy}>
                A clear daily workspace for products, stock levels, expiry
                alerts, and the decisions that keep your store moving.
              </Text>
            </View>
            <View style={styles.storyStats}>
              <View>
                <Text style={styles.storyNumber}>1 view</Text>
                <Text style={styles.storyLabel}>for your whole inventory</Text>
              </View>
              <View>
                <Text style={styles.storyNumber}>Always</Text>
                <Text style={styles.storyLabel}>ready for the shop floor</Text>
              </View>
            </View>
          </View>
        )}
        <View style={styles.formSide}>
          <View style={[styles.card, shadow]}>
            <BrandMark />
            <View style={styles.heading}>
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>
                Sign in to manage your store inventory.
              </Text>
            </View>
            <View style={styles.fields}>
              {showServerBox ? (
                <View style={styles.serverBox}>
                  {needsFirstLaunchSetup ? (
                    <View style={styles.setupIntro}>
                      <Text style={styles.setupTitle}>
                        Enter your Inventory OS server URL to get started
                      </Text>
                      <Text style={styles.setupCopy}>
                        Shop devices connect to your cloud API. First login
                        requires the server URL and an internet connection.
                      </Text>
                      <View style={styles.setupOptions}>
                        <Button
                          icon="cloud-outline"
                          onPress={() => setServerHelpVisible(false)}
                          variant="secondary"
                        >
                          I have a server URL
                        </Button>
                        <Button
                          icon="help-circle-outline"
                          onPress={() => setServerHelpVisible(true)}
                          variant="ghost"
                        >
                          I do not have a URL
                        </Button>
                      </View>
                      {serverHelpVisible ? (
                        <Text style={styles.helpMessage}>
                          Contact your store admin or IT person for the server
                          URL. If you are setting up for the first time, deploy
                          the backend first.
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                  <Field
                    autoCapitalize="none"
                    autoCorrect={false}
                    icon="cloud-outline"
                    keyboardType="url"
                    label="API server"
                    onChangeText={setApiBaseUrl}
                    onSubmitEditing={() => void saveApiBaseUrl()}
                    placeholder="https://api.example.com/api/v1"
                    value={apiBaseUrl}
                  />
                  <View style={styles.serverActions}>
                    <Button
                      icon="pulse-outline"
                      loading={checkingApi}
                      onPress={() => void testApiBaseUrl()}
                      variant="secondary"
                    >
                      Test connection
                    </Button>
                    <Button
                      icon="save-outline"
                      loading={checkingApi}
                      onPress={() => void saveApiBaseUrl()}
                      variant="secondary"
                    >
                      Save server
                    </Button>
                    {desktopBridge() ? (
                      <Button
                        icon="folder-open-outline"
                        onPress={() => void openDesktopConfig()}
                        variant="ghost"
                      >
                        Config file
                      </Button>
                    ) : null}
                  </View>
                  {apiConfig?.configPath ? (
                    <Text style={styles.configPath} numberOfLines={1}>
                      Desktop config: {apiConfig.configPath}
                    </Text>
                  ) : null}
                  {connectionMessage ? (
                    <View style={styles.connectionRow}>
                      <View
                        style={[
                          styles.connectionDot,
                          connectionTone === "good"
                            ? styles.connectionDotGood
                            : styles.connectionDotWarning,
                        ]}
                      />
                      <Text
                        style={[
                          styles.connection,
                          connectionTone === "good"
                            ? styles.connectionGood
                            : styles.connectionWarning,
                        ]}
                      >
                        {connectionMessage}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : (
                <View style={styles.serverSummary}>
                  <View style={styles.connectionRow}>
                    <View
                      style={[
                        styles.connectionDot,
                        connectionTone === "good"
                          ? styles.connectionDotGood
                          : styles.connectionDotWarning,
                      ]}
                    />
                    <Text
                      style={[
                        styles.connection,
                        connectionTone === "good"
                          ? styles.connectionGood
                          : styles.connectionWarning,
                      ]}
                    >
                      {connectionMessage || "Server configuration saved."}
                    </Text>
                  </View>
                  <Button
                    variant="ghost"
                    onPress={() => setServerPanelVisible(true)}
                  >
                    Change server
                  </Button>
                </View>
              )}
              <Field
                autoCapitalize="none"
                autoComplete="email"
                icon="mail-outline"
                keyboardType="email-address"
                label="Email"
                onChangeText={setEmail}
                placeholder="you@example.com"
                value={email}
              />
              <Field
                autoCapitalize="none"
                icon="lock-closed-outline"
                label="Password"
                onChangeText={setPassword}
                onSubmitEditing={() => void submit()}
                placeholder="Enter your password"
                secureTextEntry
                value={password}
              />
              {error ? <Text style={styles.error}>{error}</Text> : null}
              <Button
                loading={submitting}
                disabled={!canSubmit}
                onPress={() => void submit()}
                style={styles.submit}
              >
                Sign in
              </Button>
              <View style={styles.secondaryActions}>
                <Link href={"/signup" as Href} asChild>
                  <Button variant="ghost">Create store</Button>
                </Link>
                <Link href={"/join-store" as Href} asChild>
                  <Button variant="ghost">Join store</Button>
                </Link>
                <Link href={"/pair-device" as Href} asChild>
                  <Button variant="ghost">Pair device</Button>
                </Link>
              </View>
            </View>
            <Text style={styles.security}>
              Secure access for your Inventory OS team.
            </Text>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
  shadow: ReturnType<typeof useTheme>["shadow"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  root: { flex: 1, flexDirection: "row" },
  story: {
    flex: 1.15,
    backgroundColor: colors.navy950,
    padding: 64,
    justifyContent: "space-between",
  },
  storyTitle: {
    maxWidth: 560,
    color: colors.white,
    fontSize: 52,
    lineHeight: 58,
    fontWeight: "900",
    letterSpacing: -1.8,
    marginTop: 92,
  },
  storyCopy: {
    maxWidth: 520,
    color: "#B9C6D8",
    fontSize: 17,
    lineHeight: 27,
    marginTop: spacing.xl,
  },
  storyStats: {
    flexDirection: "row",
    gap: 64,
  },
  storyNumber: { color: colors.white, fontSize: 24, fontWeight: "900" },
  storyLabel: { color: "#93A4BA", fontSize: 13, marginTop: 4 },
  formSide: {
    flex: 0.85,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },
  card: {
    width: "100%",
    maxWidth: 460,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 36,
  },
  heading: { marginTop: 42, marginBottom: spacing.xl, gap: 7 },
  title: {
    color: colors.text,
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: -0.7,
  },
  subtitle: { color: colors.textMuted, fontSize: 15, lineHeight: 22 },
  fields: { gap: spacing.lg },
  serverBox: {
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.canvas,
    padding: spacing.md,
  },
  serverActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  setupIntro: {
    gap: spacing.sm,
  },
  setupTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: "900",
    lineHeight: 24,
  },
  setupCopy: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 20,
  },
  setupOptions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  helpMessage: {
    color: colors.textMuted,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: 12,
    lineHeight: 18,
  },
  serverSummary: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    backgroundColor: colors.canvas,
    padding: spacing.md,
    gap: spacing.sm,
  },
  configPath: {
    color: colors.textMuted,
    fontSize: 11,
  },
  connectionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  connectionDot: {
    width: 10,
    height: 10,
    borderRadius: 99,
  },
  connectionDotGood: { backgroundColor: colors.green600 },
  connectionDotWarning: { backgroundColor: colors.red600 },
  connection: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: "700",
  },
  connectionGood: { color: colors.green600 },
  connectionWarning: { color: colors.amber600 },
  error: { color: colors.red600, fontSize: 13, lineHeight: 19 },
  submit: { width: "100%", marginTop: spacing.sm },
  secondaryActions: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: spacing.sm,
  },
  security: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: "center",
    marginTop: spacing.xl,
  },
  });
}

function normalizeLoginApiBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  if (/\/api\/v\d+$/i.test(trimmed)) return trimmed;
  return `${trimmed}/api/v1`;
}

function isPlaceholderApiUrl(value?: string | null): boolean {
  const normalized = String(value ?? "").toLowerCase();
  return (
    normalized.includes("api.example.com") ||
    normalized.includes("your-railway-url")
  );
}
