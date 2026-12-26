import { useSyncExternalStore } from 'react';
import { appNow, subscribeToAppClock } from './appClock';

const minute = () => Math.floor(appNow().getTime() / 60_000) * 60_000;

function subscribe(listener: () => void) {
  const timer = setInterval(listener, 5_000);
  const clock = subscribeToAppClock(listener);
  return () => { clearInterval(timer); clock(); };
}

/** The current minute of the app's time, as a number that changes when the minute does. */
export function useAppMinute() {
  return useSyncExternalStore(subscribe, minute, minute);
}
