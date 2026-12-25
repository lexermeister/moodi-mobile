import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { getTherapistReview, type TherapistReview } from './therapistReviewApi';

type Result = { key: string; review?: TherapistReview | null; error?: string };

export function useTherapistReview(recordingId: string | undefined, sessionVersion: string) {
  const key = recordingId ? recordingId + ':' + sessionVersion : '';
  const [result, setResult] = useState<Result>();
  const [checking, setChecking] = useState(false);
  const refreshFocused = useRef<(() => void) | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  useFocusEffect(useCallback(() => {
    if (!key || !recordingId) return;
    const web = typeof window !== 'undefined' && typeof document !== 'undefined';
    function refresh() {
      if (!recordingId || (web && document.visibilityState === 'hidden')) return;
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      setChecking(true);
      void getTherapistReview(recordingId, controller.signal).then(review => {
        if (!controller.signal.aborted) setResult({ key, review });
      }).catch(() => {
        if (!controller.signal.aborted) setResult({ key, error: 'Couldn’t check the fictional review.' });
      }).finally(() => {
        if (!controller.signal.aborted) {
          inFlight.current = null;
          setChecking(false);
        }
      });
    }
    refreshFocused.current = refresh;
    refresh();
    if (web) {
      window.addEventListener('focus', refresh);
      document.addEventListener('visibilitychange', refresh);
    }
    return () => {
      refreshFocused.current = null;
      inFlight.current?.abort();
      inFlight.current = null;
      if (web) {
        window.removeEventListener('focus', refresh);
        document.removeEventListener('visibilitychange', refresh);
      }
    };
  }, [key, recordingId]));

  return {
    review: key && result?.key === key ? result.review : undefined,
    error: key && result?.key === key ? result.error : undefined,
    checking: Boolean(key) && checking,
    refresh: () => refreshFocused.current?.(),
    update: (review: TherapistReview) => {
      inFlight.current?.abort();
      inFlight.current = null;
      setChecking(false);
      setResult({ key, review });
    },
  };
}
