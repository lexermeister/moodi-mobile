import { listRatingActions, listRatingEntries } from './actionsApi';

export async function loadMoodEntries() {
  const actions = await listRatingActions(undefined, { reuseRecent: true });
  const histories = await Promise.all(actions.map(action => listRatingEntries(action.id, { reuseRecent: true })));
  return histories.flat();
}
