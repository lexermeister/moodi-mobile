import type { DemoReminder } from '../demo/demoSteps.ts';
import { currentReminders, type ReminderFeed } from './inAppReminderDomain.ts';
import type { ActionReminder, SessionReminderCard } from './reminderTypes.ts';

export type DemoPushCard = {
  id: string; kind: DemoReminder['kind'];
  practiceLabel?: 'Practice breathing' | 'Practice relaxation';
};

/** Match the real scheduler card, not whatever happened to be first in the feed. */
export function selectDemoPushReminder({ feed, actions, session }: {
  feed: ReminderFeed; actions: ActionReminder[]; session?: SessionReminderCard;
}, reminder: DemoReminder, now: Date): DemoPushCard | undefined {
  const card = reminder.kind === 'session'
    ? session && Date.parse(session.expires_at) > now.getTime() ? session : undefined
    : reminder.kind === 'check_in'
      ? currentReminders(feed, now).find(item => item.action_id === reminder.action_id)
      : actions.find(item => item.kind === reminder.kind && item.card.action_id === reminder.action_id &&
        Date.parse(item.card.expires_at) > now.getTime())?.card;
  if (card) return {
    id: card.id, kind: reminder.kind,
    // Use the same generic category titles as Today, never the reminder's raw details.
    ...(reminder.kind === 'practice' && { practiceLabel: /breath/i.test(card.text ?? '')
      ? 'Practice breathing' as const : 'Practice relaxation' as const }),
  };
}

const names: Record<DemoPushCard['kind'], string> = {
  check_in: 'Mood check-in', activity: 'Activity', practice: 'Practice', todo: 'To-do', session: 'Session',
};

export function demoPushMessage(to: string, card: DemoPushCard, now = Date.now()) {
  return {
    to, title: `Moodi demo · ${card.kind === 'practice' ? card.practiceLabel ?? names.practice : names[card.kind]}`,
    body: 'Tap to open your fictional demo reminder.',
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
