import NetInfo, { NetInfoState } from "@react-native-community/netinfo";
import { AppState } from "react-native";
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  getConnectivityState,
  setNetworkAvailable,
  subscribeConnectivity,
} from "../lib/connectivity";
import { desktopBridge } from "../lib/desktop";
import { inventoryRepository } from "../lib/offline/inventory-repository";
import { remoteApi } from "../lib/remote-api";
import { getSession } from "../lib/session-store";
import { UNSYNCED_DATA_WARNING } from "../lib/sync-safety";
import type { SyncSummary } from "../types/api";
import { useAuth } from "./auth-provider";

type SyncContextValue = SyncSummary & {
  online: boolean;
  initialized: boolean;
  revision: number;
  syncNow(): Promise<void>;
  retryFailedSync(): Promise<void>;
};

const emptySummary: SyncSummary = {
  pendingCount: 0,
  conflictCount: 0,
  syncing: false,
  lastSyncedAt: null,
  lastError: null,
  failedItems: [],
};

const SyncContext = createContext<SyncContextValue | null>(null);

function networkAvailable(state: NetInfoState): boolean {
  return state.isConnected === true && state.isInternetReachable !== false;
}

export function SyncProvider({ children }: PropsWithChildren) {
  const { session, loading: authLoading } = useAuth();
  const [summary, setSummary] = useState<SyncSummary>(emptySummary);
  const [online, setOnline] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [revision, setRevision] = useState(0);

  const refreshSummary = useCallback(async () => {
    if (authLoading || !session) {
      setSummary(emptySummary);
      return;
    }

    try {
      setSummary(await inventoryRepository.summary());
    } catch {
      setSummary(emptySummary);
    }
  }, [authLoading, session]);

  const probeAndSync = useCallback(async () => {
    if (
      authLoading ||
      !session ||
      !getConnectivityState().networkAvailable
    ) {
      return;
    }

    try {
      await remoteApi.health();
      await inventoryRepository.synchronize();
    } catch {
      // The connectivity store is updated by the remote API client.
    } finally {
      await refreshSummary();
    }
  }, [authLoading, refreshSummary, session]);

  const handleNetworkState = useCallback(
    (state: NetInfoState) => {
      const available = networkAvailable(state);
      setNetworkAvailable(available);
      if (available) void probeAndSync();
    },
    [probeAndSync],
  );

  useEffect(() => {
    const unsubscribeConnectivity = subscribeConnectivity((state) => {
      setOnline(state.networkAvailable && state.apiReachable);
    });
    const unsubscribeRepository = inventoryRepository.subscribe((event) => {
      void refreshSummary();
      if (event.dataChanged) {
        setRevision((current) => current + 1);
      }
    });
    const unsubscribeNetwork = NetInfo.addEventListener(handleNetworkState);
    const appStateSubscription = AppState.addEventListener(
      "change",
      (state) => {
        if (state === "active") {
          void NetInfo.fetch().then(handleNetworkState);
        }
      },
    );

    return () => {
      unsubscribeConnectivity();
      unsubscribeRepository();
      unsubscribeNetwork();
      appStateSubscription.remove();
    };
  }, [handleNetworkState, refreshSummary]);

  useEffect(() => {
    let cancelled = false;

    async function initialize() {
      if (authLoading) {
        setInitialized(false);
        return;
      }

      if (!session) {
        setInitialized(true);
        setSummary(emptySummary);
        return;
      }

      try {
        await refreshSummary();
        const state = await NetInfo.fetch();
        const available = networkAvailable(state);
        setNetworkAvailable(available);
        if (available) {
          await probeAndSync();
          const activeSession = getSession();
          if (
            !cancelled &&
            activeSession?.user.storeId === session.user.storeId &&
            getConnectivityState().apiReachable
          ) {
            await inventoryRepository.refreshOfflineSnapshot();
          }
        }
      } catch {
        // Startup sync is best-effort; stale tokens and flaky networks should
        // never block the auth screens or cached offline workspace from loading.
      } finally {
        if (!cancelled) setInitialized(true);
      }
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset the auth-scoped workspace gate before async initialization starts.
    setInitialized(false);
    void initialize();
    return () => {
      cancelled = true;
    };
  }, [authLoading, probeAndSync, refreshSummary, session]);

  useEffect(() => {
    if (authLoading || !session) return;
    const interval = setInterval(() => {
      const connectivity = getConnectivityState();
      if (connectivity.networkAvailable) {
        void probeAndSync();
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [authLoading, probeAndSync, session]);

  useEffect(() => {
    const unsafeCount = summary.pendingCount + summary.conflictCount;
    desktopBridge()?.setPendingSyncState({
      hasPending: unsafeCount > 0,
      pendingCount: summary.pendingCount,
      failedCount: summary.conflictCount,
      message: UNSYNCED_DATA_WARNING,
    });
  }, [summary.conflictCount, summary.pendingCount]);

  const syncNow = useCallback(async () => {
    const state = await NetInfo.fetch();
    handleNetworkState(state);
    if (networkAvailable(state)) {
      await remoteApi.health();
      await inventoryRepository.synchronize();
      await inventoryRepository.refreshOfflineSnapshot();
      await refreshSummary();
      setRevision((current) => current + 1);
    }
  }, [handleNetworkState, refreshSummary]);

  const retryFailedSync = useCallback(async () => {
    await inventoryRepository.retryFailedSync();
    await syncNow();
    await refreshSummary();
  }, [refreshSummary, syncNow]);

  const value = useMemo(
    () => ({
      ...summary,
      online,
      initialized,
      revision,
      syncNow,
      retryFailedSync,
    }),
    [initialized, online, retryFailedSync, revision, summary, syncNow],
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncContextValue {
  const value = useContext(SyncContext);
  if (!value) {
    throw new Error("useSync must be used inside SyncProvider");
  }
  return value;
}
