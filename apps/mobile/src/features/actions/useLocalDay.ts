import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { calendarDateValue } from '../journey/upcomingSessionDateTime';

export function useLocalDay() {
  const [day, setDay] = useState(() => calendarDateValue(new Date()));
  useEffect(() => {
    let midnight: ReturnType<typeof setTimeout>;

    function updateDay() {
      clearTimeout(midnight);
      const now = new Date();
      setDay(calendarDateValue(now));
      const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      midnight = setTimeout(updateDay, nextDay.getTime() - now.getTime());
    }

    updateDay();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') updateDay();
    });
    return () => {
      clearTimeout(midnight);
      subscription.remove();
    };
  }, []);
  return day;
}
