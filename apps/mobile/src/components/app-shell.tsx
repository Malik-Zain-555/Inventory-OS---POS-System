import { Link, Slot, usePathname, type Href } from "expo-router";
import { PropsWithChildren, type ComponentProps } from "react";
import {
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { useAuth } from "../providers/auth-provider";
import { useAppSettings } from "../providers/settings-provider";
import { useTheme } from "../providers/theme-provider";
import { initials } from "../utils/format";
import type { Permission } from "../types/api";
import { BrandMark } from "./brand-mark";
import { SyncIndicator } from "./sync-indicator";
import { Icon } from "./ui/icon";

type NavItem = {
  label: string;
  href: string;
  activePrefix?: string;
  icon: ComponentProps<typeof Icon>["name"];
  permission?: Permission;
};

const navItems: NavItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: "grid-outline" as const,
  },
  {
    label: "Users",
    href: "/users",
    activePrefix: "/users",
    icon: "person-add-outline" as const,
    permission: "users.manage",
  },
  {
    label: "Requests",
    href: "/staff-requests",
    icon: "person-add-outline" as const,
    permission: "users.manage",
  },
  {
    label: "Invites",
    href: "/store-invites",
    icon: "qr-code-outline" as const,
    permission: "store.invites.manage",
  },
  {
    label: "Devices",
    href: "/devices",
    icon: "phone-portrait-outline" as const,
    permission: "devices.manage",
  },
  {
    label: "Inventory",
    href: "/inventory",
    icon: "cube-outline" as const,
  },
  {
    label: "Customers",
    href: "/customers",
    activePrefix: "/customers",
    icon: "people-outline" as const,
  },
  {
    label: "Reports",
    href: "/reports",
    icon: "bar-chart-outline" as const,
    permission: "reports.view",
  },
  {
    label: "POS",
    href: "/pos",
    icon: "cart-outline" as const,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: "settings-outline" as const,
    permission: "settings.manage",
  },
  {
    label: "Permissions",
    href: "/permissions",
    icon: "shield-checkmark-outline" as const,
    permission: "users.manage",
  },
  {
    label: "Audit",
    href: "/audit-logs",
    icon: "reader-outline" as const,
    permission: "audit.view",
  },
];

export function AppShell({ children }: PropsWithChildren) {
  const { width } = useWindowDimensions();
  const pathname = usePathname();
  const { session, logout } = useAuth();
  const { settings } = useAppSettings();
  const { colors, radius, spacing } = useTheme();
  const styles = createStyles(colors, radius, spacing);
  const desktop = width >= 900;

  if (!session) return <Slot />;

  const content = children ?? <Slot />;
  const visibleNavItems = navItems.filter(
    (item) =>
      !item.permission || session.user.permissions.includes(item.permission),
  );
  const appName = settings?.appDisplayName || "Inventory OS";

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.root}>
        {desktop ? (
          <View style={styles.sidebar}>
            <BrandMark inverted label={appName} />
            <View style={styles.sidebarNav}>
              {visibleNavItems.map((item) => {
                const active = pathname.startsWith(
                  item.activePrefix ?? item.href,
                );
                return (
                  <Link key={item.href} href={item.href as Href} asChild>
                    <Pressable
                      style={StyleSheet.flatten([
                        styles.sideLink,
                        active ? styles.sideLinkActive : null,
                      ])}
                    >
                      <Icon
                        name={item.icon}
                        size={20}
                        color={active ? colors.white : "#B9C6D8"}
                      />
                      <Text
                        style={[
                          styles.sideLinkText,
                          active ? styles.sideLinkTextActive : null,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  </Link>
                );
              })}
            </View>
            <Pressable style={styles.signOut} onPress={() => void logout()}>
              <Icon name="log-out-outline" size={19} color="#B9C6D8" />
              <Text style={styles.signOutText}>Sign out</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.main}>
          <View style={styles.topbar}>
            {desktop ? (
              <Text style={styles.workspace}>
                {settings?.storeName ?? "Store workspace"}
              </Text>
            ) : (
              <BrandMark label={appName} />
            )}
            <View style={styles.topbarActions}>
              <SyncIndicator />
              <View style={styles.profile}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {initials(session.user.name)}
                  </Text>
                </View>
                {desktop ? (
                  <View>
                    <Text style={styles.userName}>{session.user.name}</Text>
                    <Text style={styles.role}>{session.user.role}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </View>
          <View style={styles.content}>{content}</View>
          {desktop ? null : (
            <View style={styles.bottomNav}>
              {visibleNavItems.map((item) => {
                const active = pathname.startsWith(
                  item.activePrefix ?? item.href,
                );
                return (
                  <Link key={item.href} href={item.href as Href} asChild>
                    <Pressable style={styles.bottomLink}>
                      <Icon
                        name={item.icon}
                        size={22}
                        color={active ? colors.blue600 : colors.textMuted}
                      />
                      <Text
                        style={[
                          styles.bottomText,
                          active ? styles.bottomTextActive : null,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </Pressable>
                  </Link>
                );
              })}
              {session.user.role !== "CASHIER" ? (
                <Link href="/inventory/new" asChild>
                  <Pressable style={styles.addButton}>
                    <Icon name="add" size={28} color={colors.white} />
                  </Pressable>
                </Link>
              ) : null}
              <Pressable style={styles.bottomLink} onPress={() => void logout()}>
                <Icon
                  name="log-out-outline"
                  size={22}
                  color={colors.textMuted}
                />
                <Text style={styles.bottomText}>Sign out</Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  radius: ReturnType<typeof useTheme>["radius"],
  spacing: ReturnType<typeof useTheme>["spacing"],
) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.canvas },
  root: { flex: 1, flexDirection: "row" },
  sidebar: {
    width: 224,
    backgroundColor: colors.navy950,
    padding: spacing.xl,
  },
  sidebarNav: { flex: 1, marginTop: spacing.xxxl, gap: spacing.sm },
  sideLink: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  sideLinkActive: { backgroundColor: colors.blue600 },
  sideLinkText: { color: "#B9C6D8", fontSize: 14, fontWeight: "700" },
  sideLinkTextActive: { color: colors.white },
  signOut: {
    minHeight: 46,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  signOutText: { color: "#B9C6D8", fontSize: 14, fontWeight: "700" },
  main: { flex: 1, minWidth: 0 },
  topbar: {
    height: 74,
    paddingHorizontal: spacing.xl,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  workspace: { color: colors.textMuted, fontSize: 13, fontWeight: "700" },
  topbarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  profile: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.navy800,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: colors.white, fontSize: 12, fontWeight: "900" },
  userName: { color: colors.text, fontSize: 13, fontWeight: "800" },
  role: { color: colors.textMuted, fontSize: 10, fontWeight: "700" },
  content: { flex: 1, minHeight: 0 },
  bottomNav: {
    minHeight: 70,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
  },
  bottomLink: { minWidth: 62, alignItems: "center", gap: 3 },
  bottomText: { color: colors.textMuted, fontSize: 10, fontWeight: "700" },
  bottomTextActive: { color: colors.blue600 },
  addButton: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.blue600,
    alignItems: "center",
    justifyContent: "center",
    marginTop: -24,
    borderWidth: 4,
    borderColor: colors.surface,
  },
  });
}
