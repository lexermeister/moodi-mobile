import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { calendarDateValue } from '../journey/upcomingSessionDateTime';
import { appNow, subscribeToAppClock } from '../demo/appClock';

/** Today's local date. Changes at midnight, when the app returns on a later day, and when a demo moves ahead. */
export function useLocalDay() {
  const [day, setDay] = useState(() => calendarDateValue(appNow()));
  useEffect(() => {
    let midnight: ReturnType<typeof setTimeout>;

    function updateDay() {
      clearTimeout(midnight);
      const now = appNow();
      setDay(calendarDateValue(now));
      const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      midnight = setTimeout(updateDay, nextDay.getTime() - now.getTime());
    }

    updateDay();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') updateDay();
    });
    const clock = subscribeToAppClock(updateDay);
    return () => {
      clearTimeout(midnight);
      subscription.remove();
      clock();
    };
  }, []);
  return day;
}
