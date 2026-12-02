import { useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { getActionResetVersion, subscribeToActionReset } from './actionReadCache';
import { listMoodReminders } from './actionsApi';

export function useMoodReminders(refreshKey: number) {
  const resetVersion = useSyncExternalStore(subscribeToActionReset, getActionResetVersion, getActionResetVersion);
  const [result, setResult] = useState<{
    resetVersion: number;
    refreshKey: number;
    feed: Awaited<ReturnType<typeof listMoodReminders>>;
  }>();

  useFocusEffect(useCallback(() => {
    let controller: AbortController | undefined;
    let interval: ReturnType<typeof setInterval> | undefined;
    function poll() {
      if (controller) return;
      const request = new AbortController();
      controller = request;
      void listMoodReminders(request.signal).then(feed => {
        if (!request.signal.aborted) setResult({ resetVersion, refreshKey, feed });
      }, () => {
        // A transient reminder failure should not interrupt manual check-ins.
      }).finally(() => {
        if (controller === request) controller = undefined;
      });
    }
    function stop() {
      controller?.abort();
      controller = undefined;
      if (interval) clearInterval(interval);
      interval = undefined;
    }
    function start() {
      if (interval) return;
      poll();
      interval = setInterval(poll, 15_000);
    }
    if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') start();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') start();
      else stop();
    });
    return () => { subscription.remove(); stop(); };
  }, [refreshKey, resetVersion]));

  if (result?.resetVersion !== resetVersion) return undefined;
  return result.refreshKey === refreshKey ? result.feed : { ...result.feed, reminders: [] };
}
