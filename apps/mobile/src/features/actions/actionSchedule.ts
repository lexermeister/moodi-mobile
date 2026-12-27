import type { MoodCadence, RatingAction, RecordRatingCandidate } from './actionTypes';
import type { ActivityAction } from './activityTypes';
import type { PracticeAction } from './practiceTypes';
import type { TodoAction } from './todoTypes';
import { EXACT_TIME, suggestedExactTime, suggestedScheduleTimeZone } from './moodSetup';
import { suggestedTodoDueDate } from './todoDates';
import { calendarDateValue, isCalendarDate, localCalendarDate } from '../journey/upcomingSessionDateTime';
import { reminderDeviceZone, validReminderZone } from '../reminders/actionReminderRules';
import type { RecurringReminderRule } from '../reminders/reminderTypes';
import { repeatDays, repeatLabel, suggestedPlan, type SuggestedSchedule, type Weekday } from './repeatSchedule';
import { formatClockTime } from './scheduleFormatting';
import { appNow } from '../demo/appClock';

type Action = TodoAction | RatingAction | ActivityAction | PracticeAction;

export type ScheduleKind = Action['type'];
export type AlertChoice = 'off' | 'at' | 'before_15' | 'before_60' | 'before_day' | 'custom' | 'legacy';
type CustomAlert = { date: string; time: string; time_zone: string };
export type ActionSchedule = {
  date: string | null;
  time: string | null;
  time_zone: string;
  // Null when the action happens once. The days or the interval below say when it repeats.
  repeat: MoodCadence | null;
  days?: Weekday[];
  every_days?: number | null;
  end_date: string | null;
  alert: AlertChoice;
  date_only_time: string | null;
  custom: CustomAlert | null;
};

export type ActionScheduleSettings = {
  action: Action;
  confirmed: boolean;
  editable: boolean;
  available: boolean;
  category_enabled: boolean;
  revision: number;
  legacy_alert: RecurringReminderRule | null;
};

export const frequencyLabels: Record<MoodCadence, string> = { daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly' };

export const alertLabels: Record<AlertChoice, string> = {
  off: 'Off', at: 'At scheduled time', before_15: '15 min before', before_60: '1 hour before',
  before_day: '1 day before', custom: 'Custom', legacy: 'Existing reminder',
};

export function alertLabel(choice: AlertChoice, schedule: ActionSchedule) {
  return choice === 'at' && !schedule.time ? 'On scheduled date' : alertLabels[choice];
}

export function alertOptions(kind: ScheduleKind, schedule: ActionSchedule, legacy: boolean): AlertChoice[] {
  const options: AlertChoice[] = ['off', 'at'];
  if (kind !== 'record_mood') {
    if (schedule.time) options.push('before_15', 'before_60');
    options.push('before_day');
    if (!schedule.repeat) options.push('custom');
  }
  if (legacy) options.push('legacy');
  return options;
}

export function newSchedule(): ActionSchedule {
  return { date: null, time: null, time_zone: reminderDeviceZone(), repeat: null, days: [], every_days: null,
    end_date: null, alert: 'off', date_only_time: '09:00', custom: null };
}

function agreedFrequency(value?: string | null): MoodCadence | null {
  const rhythm = value?.trim() ?? '';
  if (/^(?:weekdays|every weekday|on weekdays|monday (?:to|through) friday)[.!]?$/i.test(rhythm)) return 'weekdays';
  if (/^(?:daily|(?:once )?(?:each|every) day|once a day)[.!]?$/i.test(rhythm)) return 'daily';
  if (/^(?:weekly|(?:once )?(?:each|every) week|once a week)[.!]?$/i.test(rhythm)) return 'weekly';
  return null;
}

type Agreed = { timing: string | null; frequency?: string | null; suggested_schedule?: SuggestedSchedule | null };

/** Whether the agreement ties this action to a time of day. It cannot be added without one. */
export function needsTime(candidate: Agreed) {
  return candidate.suggested_schedule?.time_required ?? false;
}

export function initialSchedule(candidate: Agreed, dates?: { sessionDate?: string | null; fictional?: boolean }) {
  return suggestedPlan(candidate.suggested_schedule, newSchedule()) ?? scheduleFromWording(candidate, dates);
}

/**
 * Maya asks to be reminded of both actions she names a time for. A summary has no place for that request yet, so her
 * sample starts with it switched on. It stays a choice on the card, reviewed like the rest of the schedule.
 */
export function withAskedReminder(schedule: ActionSchedule, asked = false): ActionSchedule {
  return asked && schedule.date && schedule.time ? { ...schedule, alert: 'at' } : schedule;
}

/** For summaries made before the AI suggested schedules, match a few exact phrases. */
function scheduleFromWording(candidate: Agreed, dates?: { sessionDate?: string | null; fictional?: boolean }): ActionSchedule {
  const timing = candidate.timing;
  const time = suggestedExactTime(timing);
  const datePhrase = timing?.replace(/(?:,?\s+at\s+|\s+)(?:(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:am|pm)|(?:[01]\d|2[0-3]):[0-5]\d)(?:\s+[A-Za-z]+\/[A-Za-z_]+)?[.!]?$/i, '');
  const date = suggestedTodoDueDate(datePhrase ?? null, dates);
  const repeat = !date ? null : agreedFrequency(candidate.frequency);
  const explicitZone = suggestedScheduleTimeZone(timing);
  return { ...newSchedule(), date, time: time || candidate.suggested_schedule?.time || null,
    ...(explicitZone && validReminderZone(explicitZone) ? { time_zone: explicitZone } : {}),
    repeat: repeat === 'weekdays' && date && [0, 6].includes(localCalendarDate(date).getDay()) ? null : repeat };
}

export function initialMoodSchedule(candidate: RecordRatingCandidate): ActionSchedule {
  if (!candidate.source_ids.length) return newSchedule();
  const plan = suggestedPlan(candidate.suggested_schedule, newSchedule());
  if (plan) {
    const agreedEnd = plan.repeat && plan.date && candidate.end_date && candidate.end_date >= plan.date ? candidate.end_date : null;
    return { ...plan, end_date: plan.end_date ?? agreedEnd };
  }
  const schedule = scheduleFromWording(candidate);
  const date = candidate.start_date ?? schedule.date;
  const repeat = date ? agreedFrequency(candidate.frequency) : null;
  const span = candidate.suggested_schedule?.duration_days;
  let end = candidate.end_date;
  if (repeat && date && span && !end) {
    const day = localCalendarDate(date);
    day.setDate(day.getDate() + span - 1);
    end = calendarDateValue(day);
  }
  return { ...schedule, date, repeat, end_date: repeat ? end : null,
    time_zone: candidate.suggested_schedule?.time_zone ?? schedule.time_zone };
}

export function savedSchedule({ action, legacy_alert: legacy }: ActionScheduleSettings): ActionSchedule {
  if (action.schedule) return action.schedule;
  const empty = newSchedule();
  if (action.type === 'todo') {
    const alert = action.reminder;
    return { ...empty, date: action.settings.due_date,
      time_zone: alert?.time_zone ?? empty.time_zone,
      custom: alert ? { date: alert.date, time: alert.time, time_zone: alert.time_zone } : null,
      alert: alert?.state === 'enabled' ? 'custom' : 'off' };
  }
  if (action.type === 'record_mood') {
    const settings = action.settings;
    // An inferred start from a prior approved plan is already part of that plan.
    const date = settings.start_date;
    const repeat = date && settings.end_date !== date ? settings.cadence ?? 'daily' : null;
    return { ...empty, date, repeat, end_date: repeat ? settings.end_date : null,
      time: settings.preferred_check_in_time, time_zone: settings.preferred_time_zone ?? empty.time_zone,
      alert: action.reminders_enabled && date && settings.preferred_check_in_time ? 'at' : 'off' };
  }
  return { ...empty, time_zone: legacy?.time_zone ?? empty.time_zone,
    alert: legacy?.state === 'enabled' ? 'legacy' : 'off' };
}

export function scheduleProblem(schedule: ActionSchedule, kind: ScheduleKind) {
  const { date, time, time_zone: zone, repeat, end_date: end, alert, custom, date_only_time: fallback } = schedule;
  if (!validReminderZone(zone.trim())) return 'This schedule’s time zone is invalid. Please reload the schedule.';
  if (repeat && !date) return 'Choose the first date to repeat this action.';
  if (end && date && end < date) return 'End repeat must be on or after the first date.';
  if (kind === 'record_mood' && end && date && (Date.parse(end) - Date.parse(date)) / 86_400_000 >= 365) {
    return 'Choose an end date within 365 days of the first check-in.';
  }
  if (alert === 'custom') {
    if (repeat) return 'Choose a relative reminder for a repeating action.';
    if (!custom || !isCalendarDate(custom.date) || !EXACT_TIME.test(custom.time)) return 'Choose a custom date and time.';
    return null;
  }
  if (alert !== 'off' && alert !== 'legacy') {
    if (!date) return 'Choose a date for this reminder.';
    if (!time && (!fallback || alert === 'before_15' || alert === 'before_60')) return 'Choose a time for this reminder.';
  }
  return null;
}

export function scheduleReady(schedule: ActionSchedule, kind: ScheduleKind, timeRequired: boolean) {
  return !scheduleProblem(schedule, kind) && !(timeRequired && (!schedule.date || !schedule.time));
}

export function schedulePayload(schedule: ActionSchedule): ActionSchedule {
  const custom = schedule.custom;
  return { ...schedule, days: repeatDays(schedule), time_zone: schedule.time_zone.trim(),
    custom: custom && isCalendarDate(custom.date) && EXACT_TIME.test(custom.time) ? custom : null };
}

export function scheduleDateLabel(date: string) {
  return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric',
    ...(localCalendarDate(date).getFullYear() === appNow().getFullYear() ? {} : { year: 'numeric' }),
  }).format(localCalendarDate(date));
}

export function scheduleSummary(schedule: ActionSchedule) {
  const when = schedule.date ? scheduleDateLabel(schedule.date) : null;
  const rhythm = repeatLabel(schedule);
  const alert = schedule.alert !== 'off' ? alertLabel(schedule.alert, schedule) : null;
  return [when, schedule.time && formatClockTime(schedule.time), rhythm, alert].filter(Boolean).join(' · ') || 'No schedule';
}

/** For a row that is open now. A timed repeat needs only its time: its first date and other days are in the plan. */
export function plannedNow(schedule: ActionSchedule) {
  const timedRepeat = schedule.repeat && schedule.time;
  return scheduleSummary({ ...schedule, alert: 'off', ...timedRepeat ? { date: null, repeat: null } : null });
}

/** When an action happens, without its reminder. Null until it has a date. */
export function plannedFor(schedule: ActionSchedule | undefined) {
  return schedule?.date ? scheduleSummary({ ...schedule, alert: 'off' }) : null;
}
