import type { ActionSchedule } from '../actions/actionSchedule';
import type { RatingAction } from '../actions/actionTypes';
import type { ActivityAction, ActivityAttempt } from '../actions/activityTypes';
import { shortTime } from '../actions/compactSchedule.ts';
import { dayInZone, moodDayKey, occursOn } from '../actions/moodSchedule.ts';
import type { PracticeAction, PracticeAttempt } from '../actions/practiceTypes';
import { todoOccurrenceDate } from '../actions/todoDates.ts';
import { latestTodoOutcome, type TodoAction } from '../actions/todoTypes.ts';
import { calendarDateValue, isCalendarDate } from '../journey/upcomingSessionDateTime.ts';

export type WaveCheckInAction = RatingAction | ActivityAction | PracticeAction | TodoAction;
type TodayStatus = 'early' | 'due';
export type WaveCheckInStatus = TodayStatus | 'draft' | 'overdue';

/** The day this suggestion refers to, in the same zone the action uses to log progress. */
export function waveCheckInDay(action: WaveCheckInAction, now: Date) {
  if (action.type === 'record_mood') return moodDayKey(action, now);
  return action.schedule ? dayInZone(now, action.schedule.time_zone).key : calendarDateValue(now);
}

function explicitDaily(frequency: string | null) {
  return /^(?:daily|every day|once (?:a|per|each) day)$/i.test(frequency?.trim() ?? '');
}

function timeStatus(time: string | null, timeZone: string | undefined, now: Date): TodayStatus {
  if (!time) return 'due';
  const clock = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit',
    minute: '2-digit', hourCycle: 'h23' }).format(now);
  return clock >= time ? 'due' : 'early';
}

function scheduledToday(schedule: ActionSchedule, now: Date): TodayStatus | null {
  if (!schedule.date || !occursOn(schedule, dayInZone(now, schedule.time_zone))) return null;
  return timeStatus(schedule.time, schedule.time_zone, now);
}

export function waveCheckInDetail(action: WaveCheckInAction, status: WaveCheckInStatus) {
  if (status !== 'early') return undefined;
  const time = action.schedule?.time ?? (action.type === 'record_mood' ? action.settings.preferred_check_in_time : null);
  return time ? shortTime(time) : undefined;
}

export function moodSuggestion(action: RatingAction, draft: boolean, now: Date): WaveCheckInStatus | null {
  if (action.schedule) {
    const status = scheduledToday(action.schedule, now);
    return draft && (status || !action.schedule.date) ? 'draft' : status;
  }
  if (draft) return 'draft';
  const { cadence, frequency, preferred_check_in_time, preferred_time_zone } = action.settings;
  return cadence || explicitDaily(frequency) ? timeStatus(preferred_check_in_time, preferred_time_zone ?? undefined, now) : null;
}

export function attemptSuggestion(action: ActivityAction | PracticeAction,
  attempts: readonly (ActivityAttempt | PracticeAttempt)[], now: Date): WaveCheckInStatus | null {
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

  if (schedule) return scheduledToday(schedule, now);
  return explicitDaily(action.settings.frequency) ? 'due' : null;
}

/** The action is already approved and pending. Keep only an unreported occurrence with a current due date. */
export function todoSuggestion(action: TodoAction, now: Date): WaveCheckInStatus | null {
  if (action.completed_at) return null;
  const schedule = action.schedule;
  const today = waveCheckInDay(action, now);
  const occurrence = todoOccurrenceDate(action, now);
  if (schedule?.repeat && (!occurrence ||
      action.occurrence_completions?.some(item => item.local_date === occurrence))) return null;
  if (latestTodoOutcome(action, occurrence)) return null;
  const due = occurrence ?? schedule?.date ?? action.settings.due_date;
  if (!isCalendarDate(due) || due > today) return null;
  if (due === today) return schedule?.date ? scheduledToday(schedule, now) : 'due';
  return Date.parse(today) - Date.parse(due) <= 7 * 86_400_000 ? 'overdue' : null;
}
