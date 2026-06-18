import { router } from "expo-router";
import { Alert } from "react-native";
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import { api } from "../lib/api";
import { inventoryRepository } from "../lib/offline/inventory-repository";
import { initializeApiConfiguration } from "../lib/remote-api";
import { UNSYNCED_DATA_WARNING } from "../lib/sync-safety";
import {
  getSession,
  hydrateSession,
  setSession,
  subscribeSession,
} from "../lib/session-store";
import type { Session, SignupPayload, SyncSummary } from "../types/api";

type AuthContextValue = {
  session: Session | null;
  loading: boolean;
  signup(payload: SignupPayload): Promise<void>;
  login(email: string, password: string): Promise<void>;
  acceptSession(session: Session): Promise<void>;
  logout(): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, updateSession] = useState<Session | null>(getSession());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = subscribeSession(updateSession);
    void initializeApiConfiguration()
      .catch(() => undefined)
      .then(() => hydrateSession())
      .finally(() => setLoading(false));
    return unsubscribe;
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const nextSession = await api.login(email, password);
    await setSession(nextSession);
    router.replace("/dashboard");
  }, []);

  const signup = useCallback(async (payload: SignupPayload) => {
    const nextSession = await api.signup(payload);
    await setSession(nextSession);
    router.replace("/dashboard");
  }, []);

  const acceptSession = useCallback(async (nextSession: Session) => {
    await setSession(nextSession);
    router.replace("/dashboard");
  }, []);

  const logout = useCallback(async () => {
    const current = getSession();
    if (current) {
      const summary = await inventoryRepository
        .summary()
        .catch((): SyncSummary | null => null);
      if (
        summary &&
        summary.pendingCount + summary.conflictCount > 0 &&
        !(await confirmUnsafeLogout(summary))
      ) {
        return;
      }
    }

    inventoryRepository.resetRuntimeState();
    await setSession(null);
    router.replace("/login");

    if (current) {
      void api.logout(current.tokens.refreshToken).catch(() => undefined);
    }
  }, []);

  const value = useMemo(
    () => ({ session, loading, signup, login, acceptSession, logout }),
    [session, loading, signup, login, acceptSession, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

function confirmUnsafeLogout(summary: SyncSummary): Promise<boolean> {
  const unsafeCount = summary.pendingCount + summary.conflictCount;
  const message =
    `There ${unsafeCount === 1 ? "is" : "are"} ${unsafeCount} unsynced ` +
    `change${unsafeCount === 1 ? "" : "s"} on this device.\n\n` +
    UNSYNCED_DATA_WARNING;

  if (
    typeof window !== "undefined" &&
    typeof window.confirm === "function"
  ) {
    return Promise.resolve(window.confirm(`${message}\n\nSign out anyway?`));
  }

  return new Promise((resolve) => {
    Alert.alert("Unsynced changes", message, [
      { text: "Stay signed in", style: "cancel", onPress: () => resolve(false) },
      {
        text: "Sign out anyway",
        style: "destructive",
        onPress: () => resolve(true),
      },
    ]);
  });
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return value;
}
