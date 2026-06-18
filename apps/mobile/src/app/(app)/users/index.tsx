import { Redirect } from "expo-router";
import { useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { PageHeader } from "../../../components/page-header";
import { Panel } from "../../../components/panel";
import { Button } from "../../../components/ui/button";
import { Field } from "../../../components/ui/field";
import { SelectField } from "../../../components/ui/select-field";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../../components/ui/screen-state";
import { StatusTag } from "../../../components/ui/status-tag";
import { useAsyncData } from "../../../hooks/use-async-data";
import { api, ApiError } from "../../../lib/api";
import { useAuth } from "../../../providers/auth-provider";
import { useTheme } from "../../../providers/theme-provider";
import type { Role, User, UserPayload, UserUpdatePayload } from "../../../types/api";
import { formatDate } from "../../../utils/format";

const roleOptions: { label: string; value: Role | "" }[] = [
  { label: "All roles", value: "" },
  { label: "Admin", value: "ADMIN" },
  { label: "Manager", value: "MANAGER" },
  { label: "Cashier", value: "CASHIER" },
];

const editableRoleOptions = roleOptions.filter(
  (option): option is { label: string; value: Role } => option.value !== "",
);

const statusOptions = [
  { label: "All statuses", value: "" },
  { label: "Active", value: "ACTIVE" },
  { label: "Disabled", value: "DISABLED" },
];

type UserForm = {
  name: string;
  email: string;
  phone: string;
  password: string;
  role: Role;
  status: "ACTIVE" | "DISABLED";
};

const emptyForm: UserForm = {
  name: "",
  email: "",
  phone: "",
  password: "",
  role: "CASHIER",
  status: "ACTIVE",
};

export default function UsersScreen() {
  const { width } = useWindowDimensions();
  const { session } = useAuth();
  const { colors, radius, shadow, spacing } = useTheme();
  const styles = createStyles(colors, radius, shadow, spacing);
  const compact = width < 920;
  const [draftQuery, setDraftQuery] = useState("");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<Role | "">("");
  const [status, setStatus] = useState("");
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [form, setForm] = useState<UserForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [revision, setRevision] = useState(0);
  const state = useAsyncData(
    () =>
      api.users({
        query,
        role: role || undefined,
        status: status || undefined,
        limit: 100,
      }),
    [query, role, status, revision],
  );

  if (!session?.user.permissions.includes("users.manage")) {
    return <Redirect href="/dashboard" />;
  }

  if (state.loading && !state.data) {
    return <LoadingState label="Loading team profiles..." />;
  }

  if (state.error && !state.data) {
    return <ErrorState message={state.error.message} onRetry={state.reload} />;
  }

  const users = state.data?.items ?? [];

  function editUser(user: User) {
    setSelectedUser(user);
    setMessage("");
    setForm({
      name: user.name,
      email: user.email,
      phone: user.phone ?? "",
      password: "",
      role: user.role,
      status: user.status,
    });
  }

  function newUser() {
    setSelectedUser(null);
    setMessage("");
    setForm(emptyForm);
  }

  function update<Key extends keyof UserForm>(key: Key, value: UserForm[Key]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveUser() {
    setMessage("");
    if (!form.name.trim() || !form.email.trim()) {
      setMessage("Name and email are required.");
      return;
    }
    if (!selectedUser && form.password.length < 10) {
      setMessage("New users need a temporary password of at least 10 characters.");
      return;
    }

    setSaving(true);
    try {
      if (selectedUser) {
        const payload: UserUpdatePayload = {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || undefined,
          role: form.role,
          status: form.status,
        };
        const updated = await api.updateUser(selectedUser.id, payload);
        setSelectedUser(updated);
        setMessage("User profile updated.");
      } else {
        const payload: UserPayload = {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || undefined,
          password: form.password,
          role: form.role,
          status: form.status,
        };
        const created = await api.createUser(payload);
        setSelectedUser(created);
        setForm({ ...form, password: "" });
        setMessage("User profile created.");
      }
      setRevision((current) => current + 1);
    } catch (caught) {
      setMessage(
        caught instanceof ApiError ? caught.message : "User could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function disableUser() {
    if (!selectedUser) return;
    setSaving(true);
    setMessage("");
    try {
      const disabled = await api.disableUser(selectedUser.id);
      setSelectedUser(disabled);
      setForm((current) => ({ ...current, status: disabled.status }));
      setMessage("User has been disabled and active refresh tokens were revoked.");
      setRevision((current) => current + 1);
    } catch (caught) {
      setMessage(
        caught instanceof ApiError
          ? caught.message
          : "User could not be disabled.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function resetPassword() {
    if (!selectedUser) return;
    setSaving(true);
    setMessage("");
    try {
      const result = await api.resetUserPassword(selectedUser.id);
      setMessage(result.message);
    } catch (caught) {
      setMessage(
        caught instanceof ApiError
          ? caught.message
          : "Password reset could not be started.",
      );
    } finally {
      setSaving(false);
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
        title="User management"
        subtitle="Create staff profiles, control roles, and disable access when needed."
      >
        <Button icon="person-add-outline" onPress={newUser}>
          New user
        </Button>
      </PageHeader>

      <View style={[styles.layout, compact ? styles.layoutCompact : null]}>
        <View style={styles.listColumn}>
          <View style={styles.filters}>
            <View style={styles.searchField}>
              <Field
                label="Search users"
                icon="search-outline"
                placeholder="Name or email"
                value={draftQuery}
                returnKeyType="search"
                onChangeText={setDraftQuery}
                onSubmitEditing={() => setQuery(draftQuery.trim())}
              />
            </View>
            <SelectField
              label="Role"
              placeholder="All roles"
              value={role}
              options={roleOptions}
              onChange={(value) => setRole(value as Role | "")}
            />
            <SelectField
              label="Status"
              placeholder="All statuses"
              value={status}
              options={statusOptions}
              onChange={setStatus}
            />
            <Button
              variant="secondary"
              onPress={() => setQuery(draftQuery.trim())}
            >
              Search
            </Button>
          </View>

          <Panel
            title="Team profiles"
            subtitle={`${state.data?.pagination.total ?? 0} users`}
          >
            {users.length === 0 ? (
              <EmptyState
                title="No users found"
                message="Try a different search term or create a new profile."
              />
            ) : (
              users.map((user) => {
                const active = selectedUser?.id === user.id;
                return (
                  <Pressable
                    key={user.id}
                    style={({ pressed }) => [
                      styles.userRow,
                      active ? styles.userRowActive : null,
                      pressed ? styles.pressed : null,
                    ]}
                    onPress={() => editUser(user)}
                  >
                    <View style={styles.userCopy}>
                      <Text style={styles.userName}>{user.name}</Text>
                      <Text style={styles.userMeta}>{user.email}</Text>
                      <Text style={styles.userMeta}>
                        Last login{" "}
                        {user.lastLoginAt ? formatDate(user.lastLoginAt) : "Never"}
                      </Text>
                    </View>
                    <View style={styles.userTags}>
                      <StatusTag tone={user.role === "ADMIN" ? "success" : "neutral"}>
                        {user.role}
                      </StatusTag>
                      <StatusTag
                        tone={user.status === "ACTIVE" ? "success" : "danger"}
                      >
                        {user.status}
                      </StatusTag>
                    </View>
                  </Pressable>
                );
              })
            )}
          </Panel>
        </View>

        <View style={styles.formColumn}>
          <Panel
            title={selectedUser ? "Edit user" : "Create user"}
            subtitle={
              selectedUser
                ? "Change profile details, role, or active status."
                : "Create an admin, manager, or cashier profile."
            }
          >
            <View style={styles.form}>
              <Field
                label="Name"
                placeholder="Staff member name"
                value={form.name}
                onChangeText={(value) => update("name", value)}
              />
              <Field
                autoCapitalize="none"
                keyboardType="email-address"
                label="Email"
                placeholder="staff@example.com"
                value={form.email}
                onChangeText={(value) => update("email", value)}
              />
              <Field
                keyboardType="phone-pad"
                label="Phone optional"
                placeholder="+1 555 0100"
                value={form.phone}
                onChangeText={(value) => update("phone", value)}
              />
              {!selectedUser ? (
                <Field
                  label="Temporary password"
                  placeholder="At least 10 characters"
                  secureTextEntry
                  value={form.password}
                  onChangeText={(value) => update("password", value)}
                />
              ) : null}
              <SelectField
                label="Role"
                placeholder="Choose role"
                value={form.role}
                options={editableRoleOptions}
                onChange={(value) => update("role", value as Role)}
              />
              <SelectField
                label="Status"
                placeholder="Choose status"
                value={form.status}
                options={statusOptions.slice(1)}
                onChange={(value) =>
                  update("status", value as "ACTIVE" | "DISABLED")
                }
              />
              {message ? <Text style={styles.message}>{message}</Text> : null}
              <View style={styles.actions}>
                {selectedUser ? (
                  <>
                    <Button
                      variant="secondary"
                      loading={saving}
                      onPress={() => void resetPassword()}
                    >
                      Reset password
                    </Button>
                    <Button
                      variant="danger"
                      disabled={selectedUser.status === "DISABLED"}
                      loading={saving}
                      onPress={() => void disableUser()}
                    >
                      Disable
                    </Button>
                  </>
                ) : null}
                <Button loading={saving} onPress={() => void saveUser()}>
                  {selectedUser ? "Save changes" : "Create user"}
                </Button>
              </View>
            </View>
          </Panel>
        </View>
      </View>
    </ScrollView>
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
    content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: 56 },
    contentCompact: { padding: spacing.lg },
    layout: { flexDirection: "row", gap: spacing.lg, alignItems: "flex-start" },
    layoutCompact: { flexDirection: "column" },
    listColumn: { flex: 1.15, minWidth: 0, gap: spacing.lg },
    formColumn: { flex: 0.85, minWidth: 0 },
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
    searchField: { minWidth: 240, flex: 1 },
    userRow: {
      minHeight: 84,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.md,
    },
    userRowActive: { backgroundColor: colors.blue50 },
    userCopy: { flex: 1, minWidth: 0, gap: 3 },
    userName: { color: colors.text, fontSize: 14, fontWeight: "900" },
    userMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
    userTags: { alignItems: "flex-end", gap: 6 },
    form: { padding: spacing.lg, gap: spacing.lg },
    actions: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "flex-end",
      gap: spacing.sm,
    },
    message: { color: colors.textMuted, fontSize: 13, lineHeight: 20 },
    pressed: { opacity: 0.72 },
  });
}
