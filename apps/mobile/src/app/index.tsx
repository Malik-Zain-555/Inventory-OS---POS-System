import { Redirect } from "expo-router";

import { LoadingState } from "../components/ui/screen-state";
import { useAuth } from "../providers/auth-provider";

export default function IndexScreen() {
  const { loading, session } = useAuth();

  if (loading) {
    return <LoadingState label="Opening Inventory OS..." />;
  }

  return <Redirect href={session ? "/dashboard" : "/login"} />;
}
