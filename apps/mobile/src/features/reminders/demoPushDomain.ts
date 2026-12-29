import type { DemoReminder } from '../demo/demoSteps.ts';
import { practiceTitle } from '../actions/practiceFlowDomain.ts';
import { currentReminders, type ReminderFeed } from './inAppReminderDomain.ts';
import type { ActionReminder, SessionReminderCard } from './reminderTypes.ts';

export type PushCopy = { title: string; body: string };
/** Other people may see a locked screen, so this is all a notification says until details are on. */
export const discreetPush: PushCopy = { title: 'Moodi', body: 'You have a reminder in Moodi.' };
export const checkInPush: PushCopy = { title: 'Time for your check-in', body: 'Take a moment to reflect on how your day has been.' };

export type DemoPushCard = {
  id: string; kind: DemoReminder['kind'];
  /** Shown only when the person turned details on. */
  details?: PushCopy;
};

/**
 * The name and the server's checked reason, as in a scheduled notification (`push_reminders.py` in the backend).
 * A prepared check-in can mention how someone has been, so its words stay inside Moodi. The server also leaves out
 * a sensitive activity or practice name. This app has no such check, so those two get a general name.
 */
function pushDetails(name: string | null | undefined, reason: string | null | undefined): PushCopy | undefined {
  return name && reason ? { title: name, body: reason } : undefined;
}

function actionName({ kind, card }: ActionReminder) {
  if (kind === 'todo') return card.title;
  if (kind === 'activity') return 'Time for your activity';
  return practiceTitle({ exact_task: card.text, technique: null });
}

/** Match the real scheduler card, not whatever happened to be first in the feed. */
export function selectDemoPushReminder({ feed, actions, session }: {
  feed: ReminderFeed; actions: ActionReminder[]; session?: SessionReminderCard;
}, reminder: DemoReminder, now: Date): DemoPushCard | undefined {
  const { kind } = reminder;
  if (kind === 'session') {
    return session && Date.parse(session.expires_at) > now.getTime()
      ? { id: session.id, kind, details: pushDetails(session.text, session.context) } : undefined;
  }
  if (kind === 'check_in') {
    const card = currentReminders(feed, now).find(item => item.action_id === reminder.action_id);
    return card && { id: card.id, kind, details: checkInPush };
  }
  const action = actions.find(item => item.kind === kind && item.card.action_id === reminder.action_id &&
    Date.parse(item.card.expires_at) > now.getTime());
  return action && { id: action.card.id, kind, details: pushDetails(actionName(action), action.card.context) };
}

export function demoPushMessage(to: string, card: DemoPushCard, showDetails: boolean, now = Date.now()) {
  return {
    to, ...(showDetails && card.details ? card.details : discreetPush),
    data: { reminderId: card.id, demo: true },
    expiration: Math.floor(now / 1000) + 300,
  };
}

export function acceptedDemoPush(value: unknown): boolean {
  if (!value || typeof value !== 'object' || !('data' in value)) return false;
  const ticket = value.data;
  return Boolean(ticket && typeof ticket === 'object' && 'status' in ticket && ticket.status === 'ok' &&
    'id' in ticket && typeof ticket.id === 'string');
}
