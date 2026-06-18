import { Link, Redirect } from "expo-router";
import { useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";

import { BrandMark } from "../components/brand-mark";
import { Button } from "../components/ui/button";
import { Field } from "../components/ui/field";
import { ApiError } from "../lib/api";
import { useAuth } from "../providers/auth-provider";
import { useTheme } from "../providers/theme-provider";

export default function SignupScreen() {
  const { signup, session } = useAuth();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const [storeName, setStoreName] = useState("");
  const [businessType, setBusinessType] = useState("Retail");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (session) return <Redirect href="/dashboard" />;

  async function submit() {
    setMessage("");
    if (!storeName.trim() || !name.trim() || !email.trim() || password.length < 10) {
      setMessage("Store name, owner name, email, and a 10+ character password are required.");
      return;
    }

    setSubmitting(true);
    try {
      await signup({
        storeName: storeName.trim(),
        businessType: businessType.trim() || "Retail",
        name: name.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        password,
      });
    } catch (caught) {
      setMessage(
        caught instanceof ApiError
          ? caught.message
          : "Store account could not be created.",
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
          <View style={styles.heading}>
            <Text style={styles.title}>Create your store</Text>
            <Text style={styles.subtitle}>
              This creates a private Store workspace and makes you the Owner/Admin.
            </Text>
          </View>
          <Field label="Store name" value={storeName} onChangeText={setStoreName} />
          <Field
            label="Business type"
            value={businessType}
            onChangeText={setBusinessType}
          />
          <Field label="Owner name" value={name} onChangeText={setName} />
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
          <Field
            label="Password"
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
          {message ? <Text style={styles.message}>{message}</Text> : null}
          <Button loading={submitting} onPress={() => void submit()}>
            Create store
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
    heading: { gap: spacing.sm },
    title: { color: colors.text, fontSize: 30, fontWeight: "900" },
    subtitle: { color: colors.textMuted, fontSize: 14, lineHeight: 21 },
    message: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
  });
}
