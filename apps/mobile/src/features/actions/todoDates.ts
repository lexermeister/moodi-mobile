import { calendarDateValue, isCalendarDate, localCalendarDate, sessionTimeLabel } from '../journey/upcomingSessionDateTime.ts';
import { dayInZone, occursOn } from './moodSchedule.ts';
import type { TodoAction } from './todoTypes';

const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september',
  'october', 'november', 'december'];

export function suggestedTodoDueDate(timing: string | null, {
  sessionDate, fictional = false, localToday = calendarDateValue(new Date()),
}: { sessionDate?: string | null; fictional?: boolean; localToday?: string } = {}): string | null {
  const phrase = timing?.trim().toLowerCase().replace(/[.!?]$/, '')
    .replace(/^(?:by|on)\s+/, '').replace(/^this\s+/, '');
  if (!phrase) return null;
  if (isCalendarDate(phrase)) return phrase;
  const anchor = !fictional && isCalendarDate(sessionDate) && sessionDate <= localToday ? sessionDate : null;

  const explicit = /^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/.exec(phrase);
  if (explicit) {
    const [, monthName, day, year] = explicit;
    const month = months.indexOf(monthName) + 1;
    const dateYear = year ?? anchor?.slice(0, 4);
    if (month === 0 || !dateYear) return null;
    const date = `${dateYear}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`;
    if (!isCalendarDate(date) || (!year && anchor && date < anchor)) return null;
    return date;
  }

  if (!anchor) return null;
  const weekday = weekdays.indexOf(phrase);
  const date = localCalendarDate(anchor);
  const offset = phrase === 'today' ? 0 : phrase === 'tomorrow' ? 1 :
    weekday >= 0 ? (weekday - date.getDay() + 7) % 7 : null;
  if (offset === null) return null;
  date.setDate(date.getDate() + offset);
  const dueDate = calendarDateValue(date);
  return isCalendarDate(dueDate) ? dueDate : null;
}

/** For repeating To-dos only, completion is tied to a calendar occurrence in its own zone. */
export function todoOccurrenceDate(action: TodoAction, now = new Date()): string | null {
  const schedule = action.schedule;
  if (!schedule?.repeat) return null;
  const day = dayInZone(now, schedule.time_zone);
  return occursOn(schedule, day) ? day.key : null;
}

export function canReportTodoDate(action: TodoAction, date: string, today: string, alertDate?: string | null) {
  if (!isCalendarDate(date) || (date > today && date !== alertDate)) return false;
  if (!action.schedule?.repeat) return date <= today;
  const weekday = (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return occursOn(action.schedule, { key: date, weekday });
}

export function todoOccurrenceCompleted(action: TodoAction, occurrenceDate: string) {
  return action.occurrence_completions?.some(entry => entry.local_date === occurrenceDate) ?? false;
}

export function pendingTodos(actions: readonly TodoAction[], now = new Date()) {
  return actions.filter(action => {
    if (action.completed_at !== null) return false;
    if (!action.schedule?.repeat) return true;
    const day = todoOccurrenceDate(action, now);
    return !!day && !todoOccurrenceCompleted(action, day);
  });
}

export function todoStatus(action: TodoAction, localDay: string, now = new Date()) {
  if (action.completed_at !== null) return 'completed';
  if (action.schedule?.repeat) {
    const day = todoOccurrenceDate(action, now);
    if (day) return todoOccurrenceCompleted(action, day) ? 'completed' : 'open';
    return 'scheduled';
  }
  return action.settings.due_date && action.settings.due_date < localDay ? 'overdue' : 'open';
}

export function nextTodoOccurrence(action: TodoAction, now = new Date()) {
  const schedule = action.schedule;
  if (!schedule?.repeat || !schedule.date) return null;
  const today = dayInZone(now, schedule.time_zone).key;
  const first = new Date((today < schedule.date ? schedule.date : today) + 'T00:00:00Z');
  // Daily/weekday/weekly schedules have at most seven days between occurrences.
  for (let i = 0; i <= 7; i++) {
    const instant = new Date(first.getTime() + i * 86_400_000);
    const day = {key: instant.toISOString().slice(0, 10), weekday: (instant.getUTCDay() + 6) % 7};
    if (occursOn(schedule, day) && !todoOccurrenceCompleted(action, day.key)) return day.key;
  }
  return null;
}

export function todoDueDateLabel(date: string) {
  return localCalendarDate(date).toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
}

export function todoScheduleLabel(action: TodoAction, occurrenceDate?: string | null, now = new Date()) {
  const { due_date: dueDate } = action.settings;
  if (action.schedule?.repeat) {
    const day = occurrenceDate ?? nextTodoOccurrence(action, now);
    const frequency = { daily: 'Daily', weekdays: 'Weekdays', weekly: 'Weekly' }[action.schedule.repeat];
    return [frequency, day ? todoDueDateLabel(day) : 'Schedule ended',
      day && action.schedule.time ? sessionTimeLabel(action.schedule.time) : null].filter(Boolean).join(' · ');
  }
  if (action.schedule) {
    const time = action.schedule.time ? sessionTimeLabel(action.schedule.time) : null;
    return [dueDate && `Due ${todoDueDateLabel(dueDate)}`, time].filter(Boolean).join(' · ') || undefined;
  }
  return dueDate ? `Due ${todoDueDateLabel(dueDate)}` : action.agreed_timing ?? undefined;
}
