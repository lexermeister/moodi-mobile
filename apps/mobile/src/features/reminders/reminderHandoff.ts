import type { MoodReminder } from '../actions/moodReminderDomain.ts';
import type { WaveReminderRef } from '../shell/waveConversation.ts';
import { currentReminders, type ReminderFeed } from './inAppReminderDomain.ts';
import type { ActionReminder, SessionReminderCard } from './reminderTypes.ts';
import { appNow } from '../demo/appClock.ts';

export type OpenedReminder = ActionReminder | { kind: 'check_in'; card: MoodReminder } | { kind: 'session'; card: SessionReminderCard };

/** A tap only brings an id. It opens something when that id is among the reminders the server lists now. */
export function findReminder({ feed, actions, session }: { feed: ReminderFeed; actions: ActionReminder[]; session?: SessionReminderCard },
  id: string, now = appNow()): OpenedReminder | undefined {
  if (session?.id === id) return { kind: 'session', card: session };
  const card = currentReminders(feed, now).find(item => item.id === id);
  return card ? { kind: 'check_in', card } : actions.find(item => item.card.id === id);
}

/** Which reminder it is, without anything it says. */
export function reminderReference(reminder: OpenedReminder): WaveReminderRef {
  if (reminder.kind === 'session') return { kind: 'session', reminder_id: reminder.card.id };
  const { id, action_id, local_date, time_zone } = reminder.card;
  return { kind: reminder.kind, reminder_id: id, action_id, local_date, time_zone };
}
