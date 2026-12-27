import { useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { getActionPlanVersion, getActionResetVersion, subscribeToActionPlan, subscribeToActionReset } from './actionReadCache';

type ActionResult<T> = {
  resetVersion: number;
  refreshKey: number | string;
  planVersion: number;
  retryVersion: number;
  data?: T;
  error: unknown;
};

/** Changes when an action was added, skipped or moved, so whatever lists actions reads them again. */
export function useActionPlanVersion() {
  return useSyncExternalStore(subscribeToActionPlan, getActionPlanVersion, getActionPlanVersion);
}

export function useFocusedActionData<T>(load: () => Promise<T>, refreshKey: number | string = 0) {
  const resetVersion = useSyncExternalStore(subscribeToActionReset, getActionResetVersion, getActionResetVersion);
  const planVersion = useActionPlanVersion();
  const [result, setResult] = useState<ActionResult<T>>();
  const [retryVersion, setRetryVersion] = useState(0);

  useFocusEffect(useCallback(() => {
    const request = { resetVersion, refreshKey, planVersion, retryVersion };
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
  }, [load, planVersion, refreshKey, resetVersion, retryVersion]));

  const current = result?.resetVersion === resetVersion ? result : undefined;
  const settled = current?.refreshKey === refreshKey && current.planVersion === planVersion && current.retryVersion === retryVersion;
  return {
    data: current?.data,
    error: settled ? current.error : undefined,
    loading: current?.data === undefined && !settled,
    settled,
    retry: () => setRetryVersion(version => version + 1),
  };
}
