import { listRatingActions, listRatingEntries } from './actionsApi';
import type { RatingAction } from './actionTypes';
import { latestMoodDraft } from './moodWizardDomain';
import { todayRead } from './homeRows';
import { hasConfirmedMoodForToday, isMoodActionDue } from './moodSchedule';
import { appNow } from '../demo/appClock';

export async function loadTodayMoodActions(options = { reuseRecent: true }, approved?: RatingAction[], now = appNow()) {
  const actions = approved ?? await listRatingActions(undefined, options);
  const rows = await Promise.all(actions.filter(action => isMoodActionDue(action, now)).map(async action => {
    const entries = await listRatingEntries(action.id, options);
    const draft = latestMoodDraft(entries, action, now);
    const confirmedToday = hasConfirmedMoodForToday(action, entries, now);
    const complete = action.schedule && !action.schedule.date ?
      !draft && entries.some(entry => entry.status === 'confirmed') : confirmedToday;
    return { action, draft, complete, confirmedToday };
  }));
  return todayRead(rows.filter(row => !row.complete), actions, now);
}
