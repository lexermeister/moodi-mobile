import type { RatingEntry } from '../actions/actionTypes';
import { calendarDateValue, localCalendarDate, sessionTimeLabel } from '../journey/upcomingSessionDateTime.ts';
import { otherMeasures } from '../actions/moodMeasures.ts';
import { practiceDuration } from '../actions/practiceFlowDomain.ts';
import type { PracticeAction, PracticeAttempt } from '../actions/practiceTypes';
import { latestTodoOutcome, todoOutcomeLabels, todoTitle, type TodoAction } from '../actions/todoTypes.ts';
import { appNow } from '../demo/appClock.ts';
import type { WaveTool } from './waveConversation';

/** What the server stored, copied from the saved record. Moodi's replies bring one. A check-in in the chat builds its own below. */
export type WaveReceipt = {
  kind: 'mood' | 'activity' | 'practice' | 'todo' | 'reminder' | 'note';
  /** Every receipt except a note is about an agreed action. */
  action_id: string | null;
  entry_id: string | null;
  title: string;
  day: string | null;
  occurrence_date: string | null;
  time: string | null;
  outcome: 'completed' | 'partly_completed' | 'skipped' | 'stopped_early' | null;
  actual_minutes: number | null;
  mood_value: number | null;
  mood_label: string | null;
  energy_value?: number | null;
  sleep_quality_value?: number | null;
  motivation_value?: number | null;
  /** Only a check-in in the chat has these. The server's receipts carry the minutes alone. */
  timer_used?: boolean;
  timer_elapsed_seconds?: number;
};

const outcomeLabels = { ...todoOutcomeLabels, skipped: 'Skipped', stopped_early: 'Stopped early' } as const;
const blank = { occurrence_date: null, time: null, outcome: null, actual_minutes: null, mood_value: null, mood_label: null };
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Each one takes the record the server returned, never what was on screen. An unconfirmed record gets no receipt.
export function moodReceipt(entry: RatingEntry): WaveReceipt | null {
  if (entry.status !== 'confirmed') return null;
  const { values } = entry;
  return { ...blank, kind: 'mood', action_id: entry.action_id, entry_id: entry.id, title: 'Record mood', day: values.relevant_date,
    mood_value: values.mood_value, mood_label: values.mood_label, energy_value: values.energy_value,
    sleep_quality_value: values.sleep_quality_value, motivation_value: values.motivation_value };
}
export function practiceReceipt({ settings }: Pick<PracticeAction, 'settings'>, attempt: PracticeAttempt): WaveReceipt | null {
  if (attempt.status !== 'confirmed') return null;
  return { ...blank, kind: 'practice', action_id: attempt.action_id, entry_id: attempt.id, title: practiceName(settings),
    day: attempt.relevant_date, outcome: attempt.outcome, actual_minutes: attempt.actual_minutes,
    timer_used: attempt.timer_used, timer_elapsed_seconds: attempt.timer_elapsed_seconds };
}
export function todoReceipt(action: TodoAction, occurrence: string | null): WaveReceipt | null {
  const saved = latestTodoOutcome(action, occurrence);
  return saved ? { ...blank, kind: 'todo', action_id: action.id, entry_id: saved.id, title: sentence(todoTitle(action.title, action.settings.exact_task)),
    day: saved.relevant_date, occurrence_date: saved.occurrence_date, outcome: saved.outcome } : null;
}
/** Whether Moodi just saved what this open check-in is for. A changed reminder or another day's entry leaves it alone. */
export function savedInstead(receipt: WaveReceipt | null | undefined, tool: Pick<WaveTool, 'kind' | 'actionId' | 'day'>) {
  return receipt?.kind === tool.kind && receipt.action_id === tool.actionId &&
    (!tool.day || (receipt.occurrence_date ?? receipt.day) === tool.day);
}
/** A standalone to-do can be editing any available date, including an earlier occurrence. */
export function savedTodoReport(receipt: WaveReceipt | null | undefined, actionId: string, day: string, recurring: boolean) {
  return Boolean(day && receipt?.kind === 'todo' && receipt.action_id === actionId && receipt.entry_id && receipt.outcome &&
    (recurring ? receipt.occurrence_date === day : receipt.occurrence_date === null && receipt.day === day));
}
/** Another attempt at the same practice, even on the same day, leaves this draft alone. */
export function savedPracticeDraft(receipt: WaveReceipt | null | undefined, actionId: string, draftId: string | null) {
  return Boolean(draftId && receipt?.kind === 'practice' && receipt.action_id === actionId && receipt.entry_id === draftId && receipt.outcome);
}
export function practiceName(settings: Pick<PracticeAction['settings'], 'technique' | 'exact_task'>) {
  return sentence(settings.technique?.trim() || settings.exact_task);
}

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
  const label = outcome && (kind === 'todo' ? { ...outcomeLabels, ...todoOutcomeLabels } : outcomeLabels)[outcome];
  return { title, detail: [label, practiceDuration(receipt).length, when].filter(Boolean).join(' · '),
    entry: kind === 'todo' ? ['todo', receipt.action_id, receipt.occurrence_date].filter(Boolean).join(':')
      : entry && `${kind}:${entry}` };
}
