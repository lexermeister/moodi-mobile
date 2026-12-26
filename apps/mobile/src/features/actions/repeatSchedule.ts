import { calendarDateValue, isCalendarDate, localCalendarDate } from '../journey/upcomingSessionDateTime.ts';
import { localMoodDate } from './moodPreparationDomain.ts';
import type { ActionSchedule } from './actionSchedule';
import type { MoodCadence } from './actionTypes';
import { appNow } from '../demo/appClock.ts';

export type Weekday = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';
export const WEEK: Weekday[] = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const CADENCE_DAYS = { daily: WEEK, weekdays: WEEK.slice(0, 5) };
export const EVERY_DAYS = { min: 2, max: 30 };

/** What the AI read from the session. Mood suggestions from older summaries have no date or repeat. */
export type SuggestedSchedule = {
  date?: string | null;
  time: string | null;
  time_zone: string | null;
  days?: Weekday[];
  every_days?: number | null;
  duration_days: number | null;
  time_required?: boolean;
};
type Repeat = { days: Weekday[] } | { every_days: number } | null;

function wholeNumber(value: unknown, min: number, max: number) {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

export function isSuggestedSchedule(value: unknown): value is SuggestedSchedule {
  if (value === null || typeof value !== 'object') return false;
  const { date, time, time_zone: zone, days, every_days: every, duration_days: duration, time_required: required } =
    value as Record<string, unknown>;
  return (date == null || isCalendarDate(date)) &&
    (time === null || (typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time))) &&
    (zone === null || typeof zone === 'string') &&
    (days === undefined || (Array.isArray(days) && days.every(day => WEEK.includes(day)))) &&
    (every == null || wholeNumber(every, EVERY_DAYS.min, EVERY_DAYS.max)) &&
    (duration === null || wholeNumber(duration, 1, 365)) &&
    (required === undefined || typeof required === 'boolean');
}

export function weekdayOf(date: string) {
  return WEEK[(localCalendarDate(date).getDay() + 6) % 7];
}

function addDays(date: string, count: number) {
  const day = localCalendarDate(date);
  day.setDate(day.getDate() + count);
  return calendarDateValue(day);
}

export function firstOccurrence(from: string, days: Weekday[]) {
  const wait = [0, 1, 2, 3, 4, 5, 6].find(count => days.includes(weekdayOf(addDays(from, count))));
  return addDays(from, wait ?? 0);
}

/** The weekdays a schedule repeats on, including one saved before days could be chosen. */
export function repeatDays({ repeat, days, every_days: every, date }: Pick<ActionSchedule, 'repeat' | 'days' | 'every_days' | 'date'>): Weekday[] {
  if (!repeat || every) return [];
  if (days?.length) return days;
  return repeat === 'weekly' ? (date ? [weekdayOf(date)] : []) : CADENCE_DAYS[repeat];
}

export function chooseRepeat(schedule: ActionSchedule, change: Repeat): ActionSchedule {
  if (!change) return { ...schedule, repeat: null, days: [], every_days: null, end_date: null };
  if ('every_days' in change) return { ...schedule, repeat: 'weekly', days: [], every_days: change.every_days };
  const days = WEEK.filter(day => change.days.includes(day));
  // Older versions of the app read only this value.
  const repeat: MoodCadence = days.length === 7 ? 'daily' : days.join() === CADENCE_DAYS.weekdays.join() ? 'weekdays' : 'weekly';
  return { ...schedule, repeat, days, every_days: null, date: schedule.date && firstOccurrence(schedule.date, days) };
}

export function toggleDay(schedule: ActionSchedule, day: Weekday): ActionSchedule {
  const days = repeatDays(schedule);
  if (days.length === 1 && days[0] === day) return schedule;
  return chooseRepeat(schedule, { days: days.includes(day) ? days.filter(item => item !== day) : [...days, day] });
}

export function chooseDate(schedule: ActionSchedule, date: string | null): ActionSchedule {
  const days = repeatDays(schedule);
  if (!date || !days.length) return { ...schedule, date };
  return chooseRepeat({ ...schedule, date }, { days: days.length === 1 ? [weekdayOf(date)] : days });
}

export function repeatLabel(schedule: ActionSchedule) {
  const { repeat, every_days: every } = schedule;
  if (!repeat) return null;
  if (every) return every % 7 ? `Every ${every} days` : every === 7 ? 'Weekly' : `Every ${every / 7} weeks`;
  if (repeat !== 'weekly') return repeat === 'daily' ? 'Daily' : 'Weekdays';
  const days = repeatDays(schedule);
  return days.length > 1 ? days.map(day => day[0].toUpperCase() + day.slice(1, 3)).join(', ') : 'Weekly';
}

/** False for a mood suggestion from an older summary, which holds only a time and a length. */
export function suggestsSchedule(suggestion: SuggestedSchedule | null | undefined): suggestion is SuggestedSchedule {
  return Boolean(suggestion && (suggestion.date || suggestion.days?.length || suggestion.every_days || suggestion.time_required));
}

/** The schedule a new summary suggests, or null when it suggests none. */
export function suggestedPlan(suggestion: SuggestedSchedule | null | undefined, empty: ActionSchedule,
  now = appNow()): ActionSchedule | null {
  if (!suggestsSchedule(suggestion)) return null;
  const { date = null, days = [], every_days: every, time, time_zone: zone, duration_days: length } = suggestion;
  const plan = { ...empty, date, time, time_zone: zone ?? empty.time_zone };
  if (!days.length && !every) return plan;
  // A repeat can be approved days after the session, so it starts on its next day from today where it runs.
  const today = localMoodDate(plan.time_zone, now);
  let first = date && (every || date > today) ? date : today;
  while (every && first < today) first = addDays(first, every);
  const repeating = chooseRepeat({ ...plan, date: first }, every ? { every_days: every } : { days });
  return { ...repeating, end_date: repeating.date && length ? addDays(repeating.date, length - 1) : null };
}
