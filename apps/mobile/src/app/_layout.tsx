import { Stack } from "expo-router";

import { AuthProvider } from "../providers/auth-provider";
import { ExpiryNotificationProvider } from "../providers/expiry-notification-provider";
import { SettingsProvider } from "../providers/settings-provider";
import { SyncProvider } from "../providers/sync-provider";
import { ThemeProvider } from "../providers/theme-provider";

export default function RootLayout() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <SyncProvider>
          <SettingsProvider>
            <ExpiryNotificationProvider>
              <Stack screenOptions={{ headerShown: false }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="login" />
                <Stack.Screen name="(app)" />
              </Stack>
            </ExpiryNotificationProvider>
          </SettingsProvider>
        </SyncProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
