import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { getTherapistReview, type TherapistReview } from './therapistReviewApi';
import { watchReminderForeground } from '../reminders/reminderEnvironment';

type Result = { key: string; review?: TherapistReview | null; error?: string };

export function useTherapistReview(recordingId: string | undefined, sessionVersion: string) {
  const key = recordingId ? recordingId + ':' + sessionVersion : '';
  const [result, setResult] = useState<Result>();
  const [checking, setChecking] = useState(false);
  const refreshFocused = useRef<(() => void) | null>(null);
  const focusedKey = useRef<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);
  const currentReview = useRef<TherapistReview | null>(null);

  useFocusEffect(useCallback(() => {
    if (!key || !recordingId) return;
    let lastChecked = 0;
    let foreground = false;

    function refresh(background = false) {
      if (!recordingId || !foreground || (background && inFlight.current)) return;
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      lastChecked = Date.now();
      if (!background) setChecking(true);
      void getTherapistReview(recordingId, controller.signal).then(review => {
        if (controller.signal.aborted) return;
        currentReview.current = review;
        setResult({ key, review });
      }).catch(() => {
        if (controller.signal.aborted) return;
        currentReview.current = null;
        setResult({ key, error: 'Couldn’t check the fictional review.' });
      }).finally(() => {
        if (!controller.signal.aborted) {
          inFlight.current = null;
          setChecking(false);
        }
      });
    }

    // Same polling rules on web and phone; AppState/visibility lifecycle is platform-specific.
    function onReturn() { foreground = true; refresh(); }
    function onLeave() {
      foreground = false;
      inFlight.current?.abort();
      inFlight.current = null;
      setChecking(false);
    }
    focusedKey.current = key;
    refreshFocused.current = () => refresh();
    const stopForeground = watchReminderForeground(onReturn, onLeave);
    const poll = setInterval(() => {
      const delay = currentReview.current?.status === 'pending' ? 4_000 : 20_000;
      if (Date.now() - lastChecked >= delay) refresh(true);
    }, 1_000);
    return () => {
      focusedKey.current = null;
      refreshFocused.current = null;
      inFlight.current?.abort();
      inFlight.current = null;
      currentReview.current = null;
      foreground = false;
      clearInterval(poll);
      stopForeground();
    };
  }, [key, recordingId]));

  return {
    review: key && result?.key === key ? result.review : undefined,
    error: key && result?.key === key ? result.error : undefined,
    checking: Boolean(key) && (checking || result?.key !== key),
    refresh: () => refreshFocused.current?.(),
    update: (review: TherapistReview) => {
      if (focusedKey.current !== key) return;
      inFlight.current?.abort();
      inFlight.current = null;
      currentReview.current = review;
      setChecking(false);
      setResult({ key, review });
    },
  };
}
