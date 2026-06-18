import { PropsWithChildren, useEffect } from "react";

import { scheduleExpiryNotificationsFromCache } from "../lib/expiry-notifications";
import { useAuth } from "./auth-provider";
import { useSync } from "./sync-provider";

export function ExpiryNotificationProvider({ children }: PropsWithChildren) {
  const { session, loading } = useAuth();
  const { initialized, revision } = useSync();

  useEffect(() => {
    if (loading || !initialized || !session) return;

    void scheduleExpiryNotificationsFromCache().catch(() => undefined);
  }, [initialized, loading, revision, session]);

  return children;
}
