import { WEEKDAYS } from '../actions/moodSetup';
import { formatClockTime } from '../actions/scheduleFormatting';
import type { RecurringReminderRule, TodoReminderRule } from './reminderTypes';

export function reminderScheduleLabel(rule: TodoReminderRule | RecurringReminderRule | null) {
  if (!rule) return 'No reminder set';
  if (rule.state !== 'enabled') return 'Reminder off';
  const when = 'date' in rule
    ? new Date(`${rule.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    : rule.cadence === 'weekly' ? WEEKDAYS[rule.weekly_weekday ?? 0]
      : rule.cadence === 'weekdays' ? 'Weekdays' : 'Daily';
  return `${when} · ${formatClockTime(rule.time)}`;
}
