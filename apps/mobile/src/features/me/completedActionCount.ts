import type { RecordedActions } from '../actions/loadRecordedActions';

export function completedActionCount(history: RecordedActions) {
  if (history.incomplete) return undefined;
  const checkIns = history.entries.filter(entry => entry.status === 'confirmed').length;
  const attempts = [...history.activityAttempts, ...history.practiceAttempts];
  return checkIns + attempts.filter(attempt =>
    attempt.status === 'confirmed' && attempt.outcome === 'completed').length;
}
