import { useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { getActionResetVersion, subscribeToActionReset } from './actionReadCache';

type ActionResult<T> = {
  resetVersion: number;
  refreshKey: number | string;
  retryVersion: number;
  data?: T;
  error: unknown;
};

export function useFocusedActionData<T>(load: () => Promise<T>, refreshKey: number | string = 0) {
  const resetVersion = useSyncExternalStore(subscribeToActionReset, getActionResetVersion, getActionResetVersion);
  const [result, setResult] = useState<ActionResult<T>>();
  const [retryVersion, setRetryVersion] = useState(0);

  useFocusEffect(useCallback(() => {
    const request = { resetVersion, refreshKey, retryVersion };
    let active = true;
    void load().then(data => {
      if (active) setResult({ ...request, data, error: null });
    }, error => {
      if (active) setResult(previous => ({
        ...request,
        data: previous?.resetVersion === resetVersion ? previous.data : undefined,
        error,
      }));
    });
    return () => { active = false; };
  }, [load, refreshKey, resetVersion, retryVersion]));

  const current = result?.resetVersion === resetVersion ? result : undefined;
  const settled = current?.refreshKey === refreshKey && current.retryVersion === retryVersion;
  return {
    data: current?.data,
    error: settled ? current.error : undefined,
    loading: current?.data === undefined && !settled,
    settled,
    retry: () => setRetryVersion(version => version + 1),
  };
}
