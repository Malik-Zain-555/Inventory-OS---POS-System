import { Link } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { SafeAreaView, StyleSheet, Text, View } from "react-native";

import { BrandMark } from "../components/brand-mark";
import { Button } from "../components/ui/button";
import { Field } from "../components/ui/field";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../providers/auth-provider";
import { useTheme } from "../providers/theme-provider";

export default function PairDeviceScreen() {
  const { acceptSession } = useAuth();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const [requestedEmail, setRequestedEmail] = useState("");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function createPairing() {
    setSubmitting(true);
    setMessage("");
    try {
      const result = await api.createDevicePairing({
        requestedEmail: requestedEmail.trim() || undefined,
      });
      setCode(result.code);
      setMessage(result.message);
    } catch (caught) {
      setMessage(
        caught instanceof ApiError ? caught.message : "Pairing could not start.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const poll = useCallback(async () => {
    if (!code) return;
    const result = await api.pollDevicePairing(code);
    if (result.status === "APPROVED" && result.session) {
      await acceptSession(result.session);
      return;
    }
    setMessage(`Pairing status: ${result.status}`);
  }, [acceptSession, code]);

  useEffect(() => {
    if (!code) return undefined;
    const timer = setInterval(() => void poll().catch(() => undefined), 4000);
    return () => clearInterval(timer);
  }, [code, poll]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={[styles.card, shadow]}>
        <BrandMark />
        <Text style={styles.title}>Pair this device</Text>
        <Text style={styles.subtitle}>
          Use this when your store requires Admin approval for new devices.
        </Text>
        <Field
          autoCapitalize="none"
          keyboardType="email-address"
          label="Your account email optional"
          value={requestedEmail}
          onChangeText={setRequestedEmail}
        />
        {code ? (
          <View style={styles.codeBox}>
            <Text style={styles.codeLabel}>Show this code to Admin</Text>
            <Text style={styles.code}>{code}</Text>
          </View>
        ) : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <Button loading={submitting} onPress={() => void createPairing()}>
          Generate pairing code
        </Button>
        {code ? (
          <Button variant="secondary" onPress={() => void poll()}>
            Check approval
          </Button>
        ) : null}
        <Link href="/login" asChild>
          <Button variant="ghost">Back to login</Button>
        </Link>
      </View>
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
    safe: {
      flex: 1,
      backgroundColor: colors.canvas,
      alignItems: "center",
      justifyContent: "center",
      padding: spacing.xl,
    },
    card: {
      width: "100%",
      maxWidth: 520,
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: radius.xl,
      padding: spacing.xl,
      gap: spacing.lg,
    },
    title: { color: colors.text, fontSize: 30, fontWeight: "900" },
    subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
    message: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
    codeBox: {
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.canvas,
      padding: spacing.lg,
      gap: spacing.sm,
    },
    codeLabel: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
    code: { color: colors.text, fontSize: 34, fontWeight: "900", letterSpacing: 2 },
  });
}
