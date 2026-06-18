import { Link, router, type Href } from "expo-router";
import { useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";

import { BrandMark } from "../components/brand-mark";
import { Button } from "../components/ui/button";
import { Field } from "../components/ui/field";
import { SelectField } from "../components/ui/select-field";
import { ApiError, api } from "../lib/api";
import { useTheme } from "../providers/theme-provider";
import type { Role } from "../types/api";

const roleOptions: { label: string; value: Role }[] = [
  { label: "Cashier", value: "CASHIER" },
  { label: "Manager", value: "MANAGER" },
  { label: "Admin", value: "ADMIN" },
];

export default function JoinStoreScreen() {
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<Role>("CASHIER");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    setMessage("");
    if (!code.trim() || !name.trim() || (!email.trim() && !phone.trim())) {
      setMessage("Enter the store code, your name, and email or phone.");
      return;
    }

    setSubmitting(true);
    try {
      const request = await api.createJoinRequest({
        code: code.trim(),
        name: name.trim(),
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        requestedRole: role,
      });
      router.replace(`/pending-approval?id=${encodeURIComponent(request.id)}` as Href);
    } catch (caught) {
      setMessage(
        caught instanceof ApiError
          ? caught.message
          : "Access request could not be sent.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, shadow]}>
          <BrandMark />
          <Text style={styles.title}>Request store access</Text>
          <Text style={styles.subtitle}>
            Store codes and QR invites only send a request. An Admin must approve you before data is visible.
          </Text>
          <Field label="Store or invite code" value={code} onChangeText={setCode} />
          <Field label="Your name" value={name} onChangeText={setName} />
          <Field
            autoCapitalize="none"
            keyboardType="email-address"
            label="Email"
            value={email}
            onChangeText={setEmail}
          />
          <Field
            keyboardType="phone-pad"
            label="Phone optional"
            value={phone}
            onChangeText={setPhone}
          />
          <SelectField
            label="Requested role"
            placeholder="Role"
            value={role}
            options={roleOptions}
            onChange={(value) => setRole(value as Role)}
          />
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <Button loading={submitting} onPress={() => void submit()}>
            Send request
          </Button>
          <Link href="/login" asChild>
            <Button variant="ghost">Back to login</Button>
          </Link>
        </View>
      </ScrollView>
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
    content: { flexGrow: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },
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
