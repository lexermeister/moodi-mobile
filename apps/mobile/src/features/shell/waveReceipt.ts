import { calendarDateValue, localCalendarDate, sessionTimeLabel } from '../journey/upcomingSessionDateTime.ts';
import { todoOutcomeLabels } from '../actions/todoTypes.ts';

/** What the server stored, copied from the saved record. */
export type WaveReceipt = {
  kind: 'mood' | 'activity' | 'practice' | 'todo' | 'reminder';
  action_id: string;
  entry_id: string | null;
  title: string;
  day: string | null;
  occurrence_date: string | null;
  time: string | null;
  outcome: 'completed' | 'partly_completed' | 'skipped' | null;
  actual_minutes: number | null;
  mood_value: number | null;
  mood_label: string | null;
};

const outcomeLabels = { ...todoOutcomeLabels, skipped: 'Skipped' } as const;

function dayLabel(day: string, today: string) {
  const date = localCalendarDate(day);
  const days = Math.round((date.getTime() - localCalendarDate(today).getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === -1) return 'Yesterday';
  if (days === 1) return 'Tomorrow';
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The receipt's words, and the id Journey uses for the same entry when it lists one. */
export function receiptSummary(receipt: WaveReceipt, today = calendarDateValue(new Date())) {
  const { kind, title, day, outcome, entry_id: entry } = receipt;
  const when = day ? dayLabel(day, today) : null;
  if (kind === 'reminder') {
    return { title: 'Reminder set', entry: null,
      detail: [title, when, receipt.time && sessionTimeLabel(receipt.time)].filter(Boolean).join(' · ') };
  }
  if (kind === 'mood') {
    const rated = receipt.mood_value !== null;
    return { title: 'Mood logged', entry: rated && entry ? `mood:${entry}` : null,
      detail: [rated ? `${receipt.mood_value}/10` : receipt.mood_label, when].filter(Boolean).join(' · ') };
  }
  const label = outcome && (kind === 'todo' ? todoOutcomeLabels : outcomeLabels)[outcome];
  const minutes = receipt.actual_minutes === null ? null : `${receipt.actual_minutes} min`;
  return { title, detail: [label, minutes, when].filter(Boolean).join(' · '),
    entry: kind === 'todo' ? ['todo', receipt.action_id, receipt.occurrence_date].filter(Boolean).join(':')
      : entry && `${kind}:${entry}` };
}
