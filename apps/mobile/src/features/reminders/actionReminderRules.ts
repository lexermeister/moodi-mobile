import { EXACT_TIME, suggestedCadence, suggestedExactTime, validMoodSchedule, WEEKDAYS, type MoodSchedule } from '../actions/moodSetup';
import { suggestedTodoDueDate } from '../actions/todoDates';
import { isCalendarDate } from '../journey/upcomingSessionDateTime';
import type { RecurringReminderRule, TodoReminderRule } from './reminderTypes';

export function reminderDeviceZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export function validReminderZone(zone: string) {
  if (!/^[A-Za-z][A-Za-z0-9_/+.-]{0,119}$/.test(zone)) return false;
  try {
    new Intl.DateTimeFormat(undefined, { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function suggestedTiming(timing: string | null) {
  const text = timing?.replace(/\b([ap])\.m\.?/gi, '$1m') ?? '';
  const time = suggestedExactTime(text);
  const identifier = text.match(/\b(?:[A-Za-z]+(?:\/[A-Za-z_+-]+)+|UTC|GMT)\b/)?.[0];
  if (identifier && validReminderZone(identifier)) return { time, time_zone: identifier };
  const zones = Intl.supportedValuesOf?.('timeZone') ?? [];
  const cityZones = zones.filter(zone => {
    const city = zone.split('/').at(-1)?.replaceAll('_', ' ').toLowerCase();
    return city && text.toLowerCase().includes(`${city} time`);
  });
  return { time, time_zone: cityZones.length === 1 ? cityZones[0] : reminderDeviceZone() };
}

export function initialTodoReminder(timing: string | null, options: Parameters<typeof suggestedTodoDueDate>[1]): TodoReminderRule {
  return {
    ...suggestedTiming(timing),
    date: suggestedTodoDueDate(timing?.split(/\s+at\s+/i)[0] ?? null, options) ?? '',
    state: 'disabled',
  };
}

export function validTodoReminder(rule: TodoReminderRule) {
  return isCalendarDate(rule.date) && EXACT_TIME.test(rule.time) && validReminderZone(rule.time_zone.trim());
}

export function initialRecurringReminder(frequency: string | null, timing: string | null): RecurringReminderRule {
  const weekdays = WEEKDAYS.flatMap((day, index) => new RegExp(`\\b${day}s?\\b`, 'i').test(`${frequency ?? ''} ${timing ?? ''}`) ? [index] : []);
  const cadence = weekdays.length === 1 ? 'weekly' : suggestedCadence(frequency);
  return {
    ...suggestedTiming(timing), cadence, weekly_weekday: cadence === 'weekly' ? weekdays[0] ?? null : null,
    state: 'disabled',
  };
}

export function scheduleFromRule(rule: RecurringReminderRule): MoodSchedule {
  return { cadence: rule.cadence, weeklyWeekday: rule.weekly_weekday, time: rule.time, timeZone: rule.time_zone };
}

export function recurringRule(schedule: MoodSchedule, state: RecurringReminderRule['state']): RecurringReminderRule {
  return { cadence: schedule.cadence, weekly_weekday: schedule.weeklyWeekday, time: schedule.time,
    time_zone: schedule.timeZone.trim(), state };
}

export function validRecurringReminder(rule: RecurringReminderRule) {
  return validMoodSchedule(scheduleFromRule(rule)) && validReminderZone(rule.time_zone.trim());
}
