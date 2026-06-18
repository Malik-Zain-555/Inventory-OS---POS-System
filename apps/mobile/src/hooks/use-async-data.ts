import { useCallback, useEffect, useRef, useState } from "react";

export function useAsyncData<T>(
  loader: () => Promise<T>,
  dependencies: readonly unknown[],
) {
  const loaderRef = useRef(loader);
  // eslint-disable-next-line react-hooks/refs -- Keep the latest caller loader without forcing every inline loader to be memoized.
  loaderRef.current = loader;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (asRefresh = false) => {
    if (asRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    try {
      setData(await loaderRef.current());
    } catch (caught) {
      setError(
        caught instanceof Error ? caught : new Error("Unable to load data"),
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- This hook owns async screen data loading when caller dependencies change.
    void load();
    // Dependencies belong to the caller and intentionally trigger a reload.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, ...dependencies]);

  return {
    data,
    error,
    loading,
    refreshing,
    reload: () => load(true),
  };
}
