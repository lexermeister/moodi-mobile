import type { ActionSchedule } from './actionSchedule';
import { appNow } from '../demo/appClock.ts';
import { calendarDateValue, localCalendarDate } from '../journey/upcomingSessionDateTime.ts';
import { localMoodDate } from './moodPreparationDomain.ts';
import { firstOccurrence, repeatDays, repeatLabel } from './repeatSchedule.ts';

/** “9 PM”, or “9:30 PM” when the minutes matter. */
export function shortTime(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: true, ...(minutes ? { minute: '2-digit' } : {}) })
    .format(new Date(2000, 0, 1, hours, minutes));
}

/** “5 min”, which never splits across two lines. */
export function shortMinutes(minutes: number) {
  return `${minutes}\u00a0min`;
}

/** “Wed, Dec 30”, with the year only when it isn’t this one. */
export function scheduleDateLabel(date: string) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric',
    ...(localCalendarDate(date).getFullYear() === appNow().getFullYear() ? {} : { year: 'numeric' }),
  }).format(localCalendarDate(date));
}

/** Today where the schedule runs. A damaged zone has its own message in the editor, so a label never fails on it. */
export function scheduleToday(schedule: ActionSchedule, now: Date) {
  try { return localMoodDate(schedule.time_zone, now); }
  catch { return calendarDateValue(now); }
}

/** A repeat on one weekday names it, because its date is left out. */
export function shortRhythm(schedule: ActionSchedule) {
  const { repeat, every_days: every, date } = schedule;
  if (!repeat) return null;
  const days = repeatDays(schedule);
  if (days.length === 1 || (every === 7 && date)) {
    const day = days[0] ?? localCalendarDate(date!).toLocaleDateString('en-US', { weekday: 'long' });
    return `${day[0].toUpperCase()}${day.slice(1)}s`;
  }
  return repeatLabel(schedule);
}

/**
 * How often, then when: “Tue, Thu · 9:30 PM”. Something that happens once leads with its date. A repeat names its first
 * date only when it starts later than its days suggest. The schedule editor shows every part.
 */
export function shortSchedule(schedule: ActionSchedule, now = appNow()) {
  const { date, time, repeat } = schedule;
  const clock = time && shortTime(time);
  if (!repeat) return [date && scheduleDateLabel(date), clock].filter(Boolean).join(' · ');
  const today = scheduleToday(schedule, now);
  const days = repeatDays(schedule);
  const expected = days.length ? firstOccurrence(today, days) : today;
  return [shortRhythm(schedule), clock, date && date > expected && `from ${scheduleDateLabel(date)}`].filter(Boolean).join(' · ');
}
