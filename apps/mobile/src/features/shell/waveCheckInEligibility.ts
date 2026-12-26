import type { ActionSchedule } from '../actions/actionSchedule';
import type { RatingAction } from '../actions/actionTypes';
import type { ActivityAction, ActivityAttempt } from '../actions/activityTypes';
import { dayInZone, moodDayKey, occursOn } from '../actions/moodSchedule.ts';
import type { PracticeAction, PracticeAttempt } from '../actions/practiceTypes';
import { todoOccurrenceDate } from '../actions/todoDates.ts';
import { latestTodoOutcome, type TodoAction } from '../actions/todoTypes.ts';
import { calendarDateValue, isCalendarDate } from '../journey/upcomingSessionDateTime.ts';

export type WaveCheckInAction = RatingAction | ActivityAction | PracticeAction | TodoAction;

/** The day this suggestion refers to, in the same zone the action uses to log progress. */
export function waveCheckInDay(action: WaveCheckInAction, now: Date) {
  if (action.type === 'record_mood') return moodDayKey(action, now);
  return action.schedule ? dayInZone(now, action.schedule.time_zone).key : calendarDateValue(now);
}

function explicitDaily(frequency: string | null) {
  return /^(?:daily|every day|once (?:a|per|each) day)$/i.test(frequency?.trim() ?? '');
}

function isScheduledNow(schedule: ActionSchedule, now: Date) {
  if (!schedule.date || !occursOn(schedule, dayInZone(now, schedule.time_zone))) return false;
  if (!schedule.time) return true;
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone: schedule.time_zone, hour: '2-digit',
    minute: '2-digit', hourCycle: 'h23' }).format(now);
  return clock >= schedule.time;
}

export function moodCanBeSuggested(action: RatingAction, draft: boolean, now: Date) {
  if (draft) return true;
  return action.schedule ? isScheduledNow(action.schedule, now)
    : Boolean(action.settings.cadence) || explicitDaily(action.settings.frequency);
}

export function attemptSuggestion(action: ActivityAction | PracticeAction,
  attempts: readonly (ActivityAttempt | PracticeAttempt)[], now: Date): 'draft' | 'due' | null {
  const { schedule } = action;
  const today = waveCheckInDay(action, now);
  const belongsToday = (item: ActivityAttempt | PracticeAttempt) =>
    (item.relevant_date ?? waveCheckInDay(action, new Date(item.created_at))) === today;
  const confirmed = attempts.filter(item => item.status === 'confirmed');
  if (confirmed.some(belongsToday)) return null;

  const draft = attempts.find(item => item.status === 'draft' && (!schedule || belongsToday(item)));
  if (draft && belongsToday(draft) && draft.action_revision === action.revision &&
      (!schedule?.date || occursOn(schedule, dayInZone(now, schedule.time_zone)))) return 'draft';
  if (draft) return null;

  const due = schedule ? isScheduledNow(schedule, now) : explicitDaily(action.settings.frequency);
  return due ? 'due' : null;
}

/** The action is already approved and pending. Keep only an unreported occurrence with a current due date. */
export function todoSuggestion(action: TodoAction, now: Date): 'due' | 'overdue' | null {
  if (action.completed_at) return null;
  const schedule = action.schedule;
  const today = waveCheckInDay(action, now);
  const occurrence = todoOccurrenceDate(action, now);
  if (schedule?.repeat && (!occurrence || !isScheduledNow(schedule, now) ||
      action.occurrence_completions?.some(item => item.local_date === occurrence))) return null;
  if (latestTodoOutcome(action, occurrence)) return null;
  const due = occurrence ?? schedule?.date ?? action.settings.due_date;
  if (!isCalendarDate(due) || due > today) return null;
  if (due === today) return !schedule?.date || isScheduledNow(schedule, now) ? 'due' : null;
  return Date.parse(today) - Date.parse(due) <= 7 * 86_400_000 ? 'overdue' : null;
}
