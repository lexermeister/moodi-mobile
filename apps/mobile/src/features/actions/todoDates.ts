import { calendarDateValue, isCalendarDate, localCalendarDate, sessionTimeLabel } from '../journey/upcomingSessionDateTime.ts';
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

export function pendingTodos(actions: readonly TodoAction[]) {
  return actions.filter(action => action.completed_at === null);
}

export function todoStatus(action: TodoAction, localDay: string) {
  if (action.completed_at !== null) return 'completed';
  return action.settings.due_date && action.settings.due_date < localDay ? 'overdue' : 'open';
}

export function todoDueDateLabel(date: string) {
  return localCalendarDate(date).toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
}

export function todoScheduleLabel(action: TodoAction) {
  const { due_date: dueDate } = action.settings;
  if (action.schedule) {
    const time = action.schedule.time ? sessionTimeLabel(action.schedule.time) : null;
    return [dueDate && `Due ${todoDueDateLabel(dueDate)}`, time].filter(Boolean).join(' · ') || undefined;
  }
  return dueDate ? `Due ${todoDueDateLabel(dueDate)}` : action.agreed_timing ?? undefined;
}
