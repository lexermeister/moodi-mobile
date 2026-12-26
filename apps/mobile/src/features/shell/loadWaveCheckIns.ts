import { listActivityAttempts, listConfirmedActions, listPracticeAttempts } from '../actions/actionsApi';
import { isRatingAction } from '../actions/actionTypes';
import { isActivityAction } from '../actions/activityTypes';
import { loadTodayMoodActions } from '../actions/loadTodayMoodActions';
import { isAttemptPending } from '../actions/pendingAttempts';
import { isPracticeAction } from '../actions/practiceTypes';
import { pendingTodos } from '../actions/todoDates';
import { isTodoAction } from '../actions/todoTypes';
import { attemptSuggestion } from './waveCheckInEligibility';

/** Read fresh approval and progress in the active workspace. A failed read cannot establish that work is due. */
export async function loadWaveCheckIns() {
  const actions = await listConfirmedActions();
  const now = new Date();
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
    moods: mood?.items.filter(item => !item.confirmedToday) ?? [],
    activities: activityResults.flatMap(result =>
      result.status === 'fulfilled' && (result.value.pending || result.value.suggestion) ? [result.value] : []),
    practices: practiceResults.flatMap(result =>
      result.status === 'fulfilled' && (result.value.pending || result.value.suggestion) ? [result.value] : []),
    todos: pendingTodos(actions.filter(isTodoAction), now),
    incomplete: !mood || [...activityResults, ...practiceResults].some(result => result.status === 'rejected'),
  };
}
