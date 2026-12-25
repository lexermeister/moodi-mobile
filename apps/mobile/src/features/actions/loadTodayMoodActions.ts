import { listRatingActions, listRatingEntries } from './actionsApi';
import { latestMoodDraft } from './moodWizardDomain';
import { hasConfirmedMoodForToday, isMoodActionDue } from './moodSchedule';

export async function loadTodayMoodActions(options = { reuseRecent: true }) {
  const actions = (await listRatingActions(undefined, options))
    .filter(action => isMoodActionDue(action));
  const rows = await Promise.all(actions.map(async action => {
    const entries = await listRatingEntries(action.id, options);
    const draft = latestMoodDraft(entries, action);
    const complete = action.schedule && !action.schedule.date ?
      !draft && entries.some(entry => entry.status === 'confirmed') : hasConfirmedMoodForToday(action, entries);
    return { action, draft, complete };
  }));
  return { items: rows.filter(row => !row.complete) };
}
