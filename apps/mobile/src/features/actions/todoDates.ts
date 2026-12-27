import { calendarDateValue, isCalendarDate, localCalendarDate } from '../journey/upcomingSessionDateTime.ts';
import { dayInZone, nextOccurrence, occursOn } from './moodSchedule.ts';
import { scheduleDateLabel, shortRhythm, shortTime } from './compactSchedule.ts';
import type { TodoAction } from './todoTypes';
import { appNow } from '../demo/appClock.ts';

const weekdays = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september',
  'october', 'november', 'december'];

export function suggestedTodoDueDate(timing: string | null, {
  sessionDate, fictional = false, localToday = calendarDateValue(appNow()),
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
export function todoOccurrenceDate(action: TodoAction, now = appNow()): string | null {
  const schedule = action.schedule;
  if (!schedule?.repeat) return null;
  const day = dayInZone(now, schedule.time_zone);
  return occursOn(schedule, day) ? day.key : null;
}

/** Where a check-in starts: the occurrence it was opened for, the one now, or today for a to-do that does not repeat. */
export function todoReportDate(action: TodoAction, occurrenceDate?: string | null, now = appNow()) {
  const timeZone = action.schedule?.time_zone ?? action.reminder?.time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = dayInZone(now, timeZone).key;
  return { today, timeZone, date: occurrenceDate ?? todoOccurrenceDate(action, now) ?? (action.schedule?.repeat ? '' : today) };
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

/** `date` only matters for a to-do that repeats. */
export function todoDone(action: TodoAction, date: string) {
  return Boolean(action.completed_at || (action.schedule?.repeat && date && todoOccurrenceCompleted(action, date)));
}

export function pendingTodos(actions: readonly TodoAction[], now = appNow()) {
  return actions.filter(action => {
    if (action.completed_at !== null) return false;
    if (!action.schedule?.repeat) return true;
    const day = todoOccurrenceDate(action, now);
    return !!day && !todoOccurrenceCompleted(action, day);
  });
}

export function todoStatus(action: TodoAction, localDay: string, now = appNow()) {
  if (action.completed_at !== null) return 'completed';
  if (action.schedule?.repeat) {
    const day = todoOccurrenceDate(action, now);
    if (day) return todoOccurrenceCompleted(action, day) ? 'completed' : 'open';
    return 'scheduled';
  }
  return action.settings.due_date && action.settings.due_date < localDay ? 'overdue' : 'open';
}

export function nextTodoOccurrence(action: TodoAction, now = appNow()) {
  if (!action.schedule?.repeat) return null;
  return nextOccurrence(action.schedule, day => !todoOccurrenceCompleted(action, day), now);
}

export function todoDueDateLabel(date: string) {
  return localCalendarDate(date).toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
}

export function todoScheduleLabel(action: TodoAction, occurrenceDate?: string | null, now = appNow()) {
  const { due_date: dueDate } = action.settings;
  if (action.schedule?.repeat) {
    const day = occurrenceDate ?? nextTodoOccurrence(action, now);
    if (!day) return [shortRhythm(action.schedule), 'Schedule ended'].join(' · ');
    const today = dayInZone(now, action.schedule.time_zone).key;
    return [shortRhythm(action.schedule), action.schedule.time && shortTime(action.schedule.time),
      day !== today && scheduleDateLabel(day)].filter(Boolean).join(' · ');
  }
  if (action.schedule) {
    const time = action.schedule.time ? shortTime(action.schedule.time) : null;
    return [dueDate && `Due ${scheduleDateLabel(dueDate)}`, time].filter(Boolean).join(' · ') || undefined;
  }
  return dueDate ? `Due ${scheduleDateLabel(dueDate)}` : action.agreed_timing ?? undefined;
}
