import { listActivityAttempts, listConfirmedActions, listPracticeAttempts } from '../actions/actionsApi';
import { isRatingAction } from '../actions/actionTypes';
import { isActivityAction } from '../actions/activityTypes';
import { loadTodayMoodActions } from '../actions/loadTodayMoodActions';
import { isAttemptPending } from '../actions/pendingAttempts';
import { isPracticeAction } from '../actions/practiceTypes';
import { pendingTodos } from '../actions/todoDates';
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
      return { action, pending: isAttemptPending(action.settings, attempts, now, action.schedule),
        suggestion: attemptSuggestion(action, attempts, now) };
    })),
    Promise.allSettled(actions.filter(isPracticeAction).map(async action => {
      const attempts = await listPracticeAttempts(action.id);
      return { action, pending: isAttemptPending(action.settings, attempts, now, action.schedule),
        suggestion: attemptSuggestion(action, attempts, now) };
    })),
  ]);
  return {
    checkedAt: now,
    moods: mood?.items.filter(item => !item.confirmedToday).map(item => ({ ...item,
      suggestion: moodSuggestion(item.action, Boolean(item.draft), now) })) ?? [],
    activities: activityResults.flatMap(result =>
      result.status === 'fulfilled' && (result.value.pending || result.value.suggestion) ? [result.value] : []),
    practices: practiceResults.flatMap(result =>
      result.status === 'fulfilled' && (result.value.pending || result.value.suggestion) ? [result.value] : []),
    todos: pendingTodos(actions.filter(isTodoAction), now).map(action => ({ action, suggestion: todoSuggestion(action, now) })),
    incomplete: !mood || [...activityResults, ...practiceResults].some(result => result.status === 'rejected'),
  };
}
