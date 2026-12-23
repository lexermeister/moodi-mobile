import { getRatingAction, listMoodReminders } from '../actions/actionsApi';
import type { RatingAction, RatingEntry } from '../actions/actionTypes';
import { loadTodayMoodActions } from '../actions/loadTodayMoodActions';
import type { MoodReminder } from '../actions/moodReminderDomain';
import { currentReminders } from './inAppReminderDomain';

type ReminderCheckIn = { action: RatingAction; reminder?: MoodReminder; draft?: RatingEntry };

export async function loadReminderCheckIn(selected: MoodReminder | undefined, preview: boolean): Promise<ReminderCheckIn | undefined> {
  const available = currentReminders(await listMoodReminders());
  const latest = selected ? available.find(reminder => reminder.id === selected.id) : available[0];
  if (latest) return { action: await getRatingAction(latest.action_id), reminder: latest };

  // A user-initiated test can open today's real check-in before the scheduler
  // publishes a reminder. The normal wizard prepares the entry if needed.
  if (preview) {
    const { items } = await loadTodayMoodActions({ reuseRecent: false });
    return items.find(({ action }) => action.settings.configuration.input_kind === 'numeric_0_10');
  }
}
