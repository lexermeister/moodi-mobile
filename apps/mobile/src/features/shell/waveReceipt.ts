import { calendarDateValue, localCalendarDate, sessionTimeLabel } from '../journey/upcomingSessionDateTime.ts';
import { otherMeasures } from '../actions/moodMeasures.ts';
import { todoOutcomeLabels } from '../actions/todoTypes.ts';
import { appNow } from '../demo/appClock.ts';

/** What the server stored, copied from the saved record. */
export type WaveReceipt = {
  kind: 'mood' | 'activity' | 'practice' | 'todo' | 'reminder' | 'note';
  /** Every receipt except a note is about an agreed action. */
  action_id: string | null;
  entry_id: string | null;
  title: string;
  day: string | null;
  occurrence_date: string | null;
  time: string | null;
  outcome: 'completed' | 'partly_completed' | 'skipped' | null;
  actual_minutes: number | null;
  mood_value: number | null;
  mood_label: string | null;
  energy_value?: number | null;
  sleep_quality_value?: number | null;
  motivation_value?: number | null;
};

const outcomeLabels = { ...todoOutcomeLabels, skipped: 'Skipped' } as const;

export function dayLabel(day: string, today = calendarDateValue(appNow())) {
  const date = localCalendarDate(day);
  const days = Math.round((date.getTime() - localCalendarDate(today).getTime()) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === -1) return 'Yesterday';
  if (days === 1) return 'Tomorrow';
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

/** The receipt's words, and the id Journey uses for the same entry when it lists one. */
export function receiptSummary(receipt: WaveReceipt, today = calendarDateValue(appNow())) {
  const { kind, title, day, outcome, entry_id: entry } = receipt;
  const when = day ? dayLabel(day, today) : null;
  if (kind === 'reminder') {
    return { title: 'Reminder set', entry: null,
      detail: [title, when, receipt.time && sessionTimeLabel(receipt.time)].filter(Boolean).join(' · ') };
  }
  if (kind === 'mood') {
    const rated = receipt.mood_value !== null;
    const others = otherMeasures(receipt);
    const mood = rated ? `${others.length ? 'Mood ' : ''}${receipt.mood_value}/10` : receipt.mood_label;
    return { title: 'Mood logged', entry: rated && entry ? `mood:${entry}` : null,
      detail: [mood, ...others, when].filter(Boolean).join(' · ') };
  }
  if (kind === 'note') return { title: 'Note saved', detail: when ?? '', entry: entry && `note:${entry}` };
  const label = outcome && (kind === 'todo' ? todoOutcomeLabels : outcomeLabels)[outcome];
  const minutes = receipt.actual_minutes === null ? null : `${receipt.actual_minutes} min`;
  return { title, detail: [label, minutes, when].filter(Boolean).join(' · '),
    entry: kind === 'todo' ? ['todo', receipt.action_id, receipt.occurrence_date].filter(Boolean).join(':')
      : entry && `${kind}:${entry}` };
}
