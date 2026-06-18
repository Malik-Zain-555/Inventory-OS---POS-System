import { Redirect } from "expo-router";

import { AppShell } from "../../components/app-shell";
import { LoadingState } from "../../components/ui/screen-state";
import { useAuth } from "../../providers/auth-provider";
import { useSync } from "../../providers/sync-provider";

export default function AuthenticatedLayout() {
  const { loading, session } = useAuth();
  const { initialized } = useSync();

  if (loading || !initialized) {
    return <LoadingState label="Loading your offline workspace..." />;
  }
  if (!session) return <Redirect href="/login" />;

  return <AppShell />;
}
