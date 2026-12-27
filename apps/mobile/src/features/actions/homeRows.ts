import { appNow } from '../demo/appClock.ts';
import { calendarDateValue } from '../journey/upcomingSessionDateTime.ts';
import { actionTitle } from './actionPresentation.ts';
import type { RatingAction } from './actionTypes';
import type { ActivityAction } from './activityTypes';
import { dayInZone, nextOccurrence } from './moodSchedule.ts';
import type { PracticeAction } from './practiceTypes';
import { nextTodoOccurrence } from './todoDates.ts';
import type { TodoAction } from './todoTypes';

export type HomeAction = RatingAction | ActivityAction | PracticeAction | TodoAction;
export type NextRow = { action: HomeAction; day: string; when: 'Tomorrow' | 'Later' };

/** Home lists at most `max` rows. A quiet day is topped up to `min`, and only with what is really planned. */
export const HOME_ROWS = { min: 3, max: 5 };

/** The recording/review takes one of the five Home places, also when viewing the same To dos in Wave. */
export function homeActionLimit(recordingActive: boolean, stage: string | undefined, needsReview: boolean | null, reviewError: boolean) {
  return recordingActive || stage === 'Processing' || stage === 'Needs retry' || reviewError || needsReview === true
    ? HOME_ROWS.max - 1 : HOME_ROWS.max;
}


export function isOneOffTodo(action: HomeAction): action is TodoAction {
  return action.type === 'todo' && !action.schedule?.repeat;
}

/**
 * One read of one kind of action: the rows open now, and every other action it looked at. Only the read that found an
 * action closed for today can say it is planned for later, so a slower read never shows today's check-in as tomorrow's.
 */
export function todayRead<A extends HomeAction, Row extends { action: A }>(items: Row[], actions: A[], now = appNow()) {
  const open = new Set(items.map(row => row.action.id));
  return { items, rest: actions.filter(action => !open.has(action.id)), day: calendarDateValue(now) };
}

/** The next day after today that an action is planned for. Null when nothing says which day that is. */
function nextRow(action: HomeAction, localDay: string, now: Date): NextRow | null {
  const zone = action.schedule?.time_zone;
  const today = zone && !isOneOffTodo(action) ? dayInZone(now, zone).key : localDay;
  let day: string | null = null;
  if (action.type === 'todo') {
    if (action.completed_at === null) day = isOneOffTodo(action) ? action.settings.due_date : nextTodoOccurrence(action, now);
  } else if (action.state === 'active' && action.schedule) day = nextOccurrence(action.schedule, date => date > today, now);
  if (!day || day <= today) return null;
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { action, day, when: day === tomorrow ? 'Tomorrow' : 'Later' };
}

/**
 * What Home lists: everything open now, unfinished check-ins first, then the nearest planned actions until there are
 * enough rows. A to-do with a later deadline is open already, so it keeps its place while there is room.
 * An action has one row, even when it is due today and planned again tomorrow.
 */
export function homeRows(open: readonly { action: HomeAction; started: boolean }[], actions: readonly HomeAction[],
  { localDay, limit = HOME_ROWS.max, now = appNow() }: { localDay: string; limit?: number; now?: Date }) {
  const today = open.filter(({ action }) => !(isOneOffTodo(action) && nextRow(action, localDay, now)));
  const due = [...today.filter(row => row.started), ...today.filter(row => !row.started)].slice(0, limit);
  // The same practice agreed in two sessions is still one thing to look forward to.
  const listed = new Set(today.flatMap(({ action }) => [action.id, actionTitle(action)]));
  const next: NextRow[] = [];
  const planned = actions.flatMap(action => nextRow(action, localDay, now) ?? []).sort((a, b) => a.day.localeCompare(b.day) ||
    (a.action.schedule?.time ?? '24:00').localeCompare(b.action.schedule?.time ?? '24:00'));
  for (const row of planned) {
    const oneOff = isOneOffTodo(row.action);
    if (listed.has(row.action.id) || (!oneOff && listed.has(actionTitle(row.action)))) continue;
    if (due.length + next.length >= (oneOff ? limit : Math.min(limit, HOME_ROWS.min))) continue;
    listed.add(row.action.id).add(actionTitle(row.action));
    next.push(row);
  }
  return { due: new Set(due.map(row => row.action.id)), next };
}
