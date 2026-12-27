import type { ActionSchedule } from './actionSchedule';
import type { RatingAction, RatingEntry } from './actionTypes';
import { EVERY_DAYS, WEEK, repeatDays } from './repeatSchedule.ts';
import { appNow } from '../demo/appClock.ts';

const weekdayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

function localDayKey(instant: Date) {
  return `${instant.getFullYear()}-${String(instant.getMonth() + 1).padStart(2, '0')}-${String(instant.getDate()).padStart(2, '0')}`;
}

function actionEndDate(action: RatingAction) {
  if (action.settings.duration_kind !== 'fixed') return null;
  if (action.settings.end_date) return action.settings.end_date;
  const start = action.settings.start_date ?? action.created_at.slice(0, 10);
  return new Date(Date.parse(`${start}T00:00:00Z`) + ((action.settings.duration_days ?? 1) - 1) * 86_400_000).toISOString().slice(0, 10);
}

export function dayInZone(instant: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long',
  }).formatToParts(instant);
  const value = (name: string) => parts.find(part => part.type === name)?.value ?? '';
  return { key: `${value('year')}-${value('month')}-${value('day')}`, weekday: weekdayNames.indexOf(value('weekday')) };
}

export function occursOn(schedule: ActionSchedule, day: ReturnType<typeof dayInZone>) {
  const { date, repeat, end_date: end, every_days: every } = schedule;
  if (!date) return true;
  if (!repeat) return day.key === date;
  if (day.key < date || (end && day.key > end)) return false;
  if (every) return (Date.parse(day.key) - Date.parse(date)) / 86_400_000 % every === 0;
  return repeatDays(schedule).includes(WEEK[day.weekday]);
}

/** The first day from today on that the schedule covers and `isOpen` accepts. A repeat waits 30 days at most. */
export function nextOccurrence(schedule: ActionSchedule, isOpen: (day: string) => boolean, now = appNow()) {
  if (!schedule.date) return null;
  const today = dayInZone(now, schedule.time_zone).key;
  const first = Date.parse(`${today < schedule.date ? schedule.date : today}T00:00:00Z`);
  for (let i = 0; i <= EVERY_DAYS.max; i++) {
    const instant = new Date(first + i * 86_400_000);
    const day = { key: instant.toISOString().slice(0, 10), weekday: (instant.getUTCDay() + 6) % 7 };
    if (occursOn(schedule, day) && isOpen(day.key)) return day.key;
  }
  return null;
}

export function isMoodActionDue(action: RatingAction, now = appNow()) {
  if (action.schedule) return action.state === 'active' && occursOn(action.schedule, dayInZone(now, action.schedule.time_zone));
  const zone = action.settings.preferred_time_zone;
  const day = zone ? dayInZone(now, zone) : { key: localDayKey(now), weekday: (now.getDay() + 6) % 7 };
  const end = actionEndDate(action);
  const start = action.settings.start_date ?? (action.settings.duration_kind === 'fixed' ? action.created_at.slice(0, 10) : null);
  if (action.state !== 'active' || (end !== null && day.key > end) || (start && day.key < start)) return false;
  if (action.settings.cadence === 'weekdays') return day.weekday < 5;
  if (action.settings.cadence === 'weekly') return day.weekday === action.settings.weekly_weekday;
  return true;
}

export function isMoodActionEditable(action: RatingAction, now = appNow()) {
  if (action.schedule) return action.state === 'active';
  const end = actionEndDate(action);
  return action.state === 'active' && (end === null || moodDayKey(action, now) <= end);
}

export function moodDayKey(action: RatingAction, now = appNow()) {
  const zone = action.schedule?.time_zone ?? action.settings.preferred_time_zone;
  return zone ? dayInZone(now, zone).key : localDayKey(now);
}

export function hasConfirmedMoodForToday(action: RatingAction, entries: RatingEntry[], now = appNow()) {
  const today = moodDayKey(action, now);
  return entries.some(entry => entry.status === 'confirmed' && (entry.values.relevant_date ?? (action.settings.preferred_time_zone ? dayInZone(new Date(entry.values.entry_time), action.settings.preferred_time_zone).key : entry.values.day_key)) === today);
}
