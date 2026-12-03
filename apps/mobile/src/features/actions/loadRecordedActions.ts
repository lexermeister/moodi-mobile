import { isPracticeAction } from './practiceTypes';
import { listActions, listPracticeAttempts, listActivityAttempts, listRatingEntries } from './actionsApi';
import { isRatingAction } from './actionTypes';
import { isActivityAction } from './activityTypes';

function fulfilledRows<T>(results: PromiseSettledResult<T[]>[]) {
  return results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
}

export async function loadRecordedActions() {
  const actions = await listActions();
  const options = { reuseRecent: true };
  const [ratingRows, activityRows, practiceRows] = await Promise.all([
    Promise.allSettled(actions.filter(isRatingAction).map(action => listRatingEntries(action.id, options))),
    Promise.allSettled(actions.filter(isActivityAction).map(action => listActivityAttempts(action.id, options))),
    Promise.allSettled(actions.filter(isPracticeAction).map(action => listPracticeAttempts(action.id, options))),
  ]);
  return {
    actions,
    entries: fulfilledRows(ratingRows),
    activityAttempts: fulfilledRows(activityRows),
    practiceAttempts: fulfilledRows(practiceRows),
    incomplete: [...ratingRows, ...activityRows, ...practiceRows].some(result => result.status === 'rejected'),
  };
}

export type RecordedActions = Awaited<ReturnType<typeof loadRecordedActions>>;
