import { Link, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { SafeAreaView, StyleSheet, Text, View } from "react-native";

import { BrandMark } from "../components/brand-mark";
import { Button } from "../components/ui/button";
import { ApiError, api } from "../lib/api";
import { useTheme } from "../providers/theme-provider";

export default function PendingApprovalScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const [status, setStatus] = useState("PENDING");
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    if (!id) return;
    try {
      const result = await api.joinRequestStatus(id);
      setStatus(result.status);
      setMessage("");
    } catch (caught) {
      setMessage(
        caught instanceof ApiError ? caught.message : "Could not check status.",
      );
    }
  }, [id]);

  useEffect(() => {
    const timer = setInterval(() => void refresh(), 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  return (
    <SafeAreaView style={styles.safe}>
      <View style={[styles.card, shadow]}>
        <BrandMark />
        <Text style={styles.title}>Approval {status.toLowerCase()}</Text>
        <Text style={styles.subtitle}>
          {status === "APPROVED"
            ? "Your request was approved. Use the credentials shared by your Admin to sign in."
            : status === "REJECTED"
              ? "Your request was rejected. Contact the store Admin if this looks wrong."
              : "Your request is waiting for an Admin. Store data is locked until approval."}
        </Text>
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <Button variant="secondary" onPress={() => void refresh()}>
          Check status
        </Button>
        <Link href="/login" asChild>
          <Button>Back to login</Button>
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
  });
}
