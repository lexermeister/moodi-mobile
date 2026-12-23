import { listRatingActions, listRatingEntries } from './actionsApi';
import { latestMoodDraft } from './moodWizardDomain';
import { hasConfirmedMoodForToday, isMoodActionDue } from './moodSchedule';

export async function loadTodayMoodActions(options = { reuseRecent: true }) {
  const actions = (await listRatingActions(undefined, options))
    .filter(action => isMoodActionDue(action));
  const rows = await Promise.all(actions.map(async action => {
    const entries = await listRatingEntries(action.id, options);
    return { action, draft: latestMoodDraft(entries, action), completedToday: hasConfirmedMoodForToday(action, entries) };
  }));
  return { items: rows.filter(row => !row.completedToday) };
}
