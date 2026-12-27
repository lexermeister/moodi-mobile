import { listActivityAttempts, listConfirmedActions, listPracticeAttempts } from '../actions/actionsApi';
import { isRatingAction } from '../actions/actionTypes';
import { isActivityAction } from '../actions/activityTypes';
import { loadTodayMoodActions } from '../actions/loadTodayMoodActions';
import { isAttemptPending } from '../actions/pendingAttempts';
import { isPracticeAction } from '../actions/practiceTypes';
import { type HomeAction } from '../actions/homeRows';
import { calendarDateValue } from '../journey/upcomingSessionDateTime';
import { pendingTodos, todoStatus } from '../actions/todoDates';
import { isTodoAction } from '../actions/todoTypes';
import { attemptSuggestion, moodSuggestion, todoSuggestion, type WaveCheckInAction } from './waveCheckInEligibility';
import { appNow } from '../demo/appClock';

/** Recheck only the selected action. The caller has already reread its approval and revision. */
export async function loadWaveCheckInStatus(action: WaveCheckInAction, now: Date) {
  switch (action.type) {
    case 'do_enjoyable_or_meaningful_activity':
      return attemptSuggestion(action, await listActivityAttempts(action.id), now);
    case 'practise_relaxation_breathing':
      return attemptSuggestion(action, await listPracticeAttempts(action.id), now);
    case 'todo':
      return todoSuggestion(action, now);
    case 'record_mood': {
      const { items: [item] } = await loadTodayMoodActions({ reuseRecent: false }, [action], now);
      return item && !item.confirmedToday ? moodSuggestion(action, Boolean(item.draft), now) : null;
    }
  }
}

/** Read fresh approval and progress in the active workspace. A failed read cannot establish that work is due. */
export async function loadWaveCheckIns() {
  const actions = await listConfirmedActions();
  const now = appNow();
  const [mood, activityResults, practiceResults] = await Promise.all([
    loadTodayMoodActions({ reuseRecent: false }, actions.filter(isRatingAction), now).catch(() => null),
    Promise.allSettled(actions.filter(isActivityAction).map(async action => {
      const attempts = await listActivityAttempts(action.id);
      return { action, pending: isAttemptPending(action.settings, attempts, now, action.schedule), started: attempts.some(item => item.status === 'draft'),
        suggestion: attemptSuggestion(action, attempts, now) };
    })),
    Promise.allSettled(actions.filter(isPracticeAction).map(async action => {
      const attempts = await listPracticeAttempts(action.id);
      return { action, pending: isAttemptPending(action.settings, attempts, now, action.schedule), started: attempts.some(item => item.status === 'draft'),
        suggestion: attemptSuggestion(action, attempts, now) };
    })),
  ]);
  const activities = activityResults.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  const practices = practiceResults.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
  const todoActions = actions.filter(isTodoAction);
  const todos = pendingTodos(todoActions, now).map(action => ({ action, suggestion: todoSuggestion(action, now) }));
  // Use exactly the same Home inputs (today's open rows and successfully read future candidates).
  // A failed read must not make today's action appear as a future plan.
  const localDay = calendarDateValue(now);
  const homeOpen = [
    ...(mood?.items ?? []).map(({ action, draft }) => ({ action, started: Boolean(draft) })),
    ...[...activities, ...practices].filter(item => item.pending).map(({ action, started }) => ({ action, started })),
    ...todos.map(({ action }) => ({ action, started: false, overdue: todoStatus(action, localDay, now) === 'overdue' }))
      .sort((a, b) => Number(a.overdue) - Number(b.overdue)),
  ];
  const homeRest: HomeAction[] = [...(mood?.rest ?? []), ...[...activities, ...practices].filter(item => !item.pending).map(item => item.action), ...todoActions];
  return {
    checkedAt: now, homeOpen, homeRest,
    moods: mood?.items.filter(item => !item.confirmedToday).map(item => ({ ...item,
      suggestion: moodSuggestion(item.action, Boolean(item.draft), now) })) ?? [],
    activities: activities.filter(item => item.pending || item.suggestion),
    practices: practices.filter(item => item.pending || item.suggestion),
    todos,
    incomplete: !mood || [...activityResults, ...practiceResults].some(result => result.status === 'rejected'),
  };
}
