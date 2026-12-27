import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { subscribeToAppClock } from '../demo/appClock';
import type { UpcomingSessionDraft } from './upcomingSessionDateTime';
import { loadUpcomingSession } from './sharedUpcomingSessionStorage';

export function useUpcomingSessionSchedule() {
  const [schedule, setSchedule] = useState<UpcomingSessionDraft | null>();
  const [loadError, setLoadError] = useState(false);
  const pending = useRef<AbortController | null>(null);

  const reload = useCallback(() => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    void loadUpcomingSession().then(value => {
      if (!controller.signal.aborted) {
        setSchedule(value);
        setLoadError(false);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError(true);
    });
  }, []);

  useFocusEffect(useCallback(() => {
    reload();
    const clock = subscribeToAppClock(reload);
    return () => { clock(); pending.current?.abort(); };
  }, [reload]));

  function retry() {
    setLoadError(false);
    setSchedule(undefined);
    reload();
  }

  return { schedule, setSchedule, loadError, retry };
}
