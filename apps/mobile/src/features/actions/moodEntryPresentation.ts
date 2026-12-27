import type { RatingEntry, RatingEntryValues } from './actionTypes';
import { otherMeasures } from './moodMeasures.ts';

export function capturedEntryDate(entry: RatingEntry) {
  return new Date(Date.parse(entry.values.entry_time) + entry.values.timezone_offset_minutes * 60_000);
}

export function entryTimeLabel(entry: RatingEntry) {
  return capturedEntryDate(entry).toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC',
  });
}

/** The offset an entry was recorded in, only when it differs from the reader's own. */
export function entryOffsetLabel(entry: RatingEntry) {
  const offset = entry.values.timezone_offset_minutes;
  if (offset === -new Date(entry.values.entry_time).getTimezoneOffset()) return null;
  const sign = offset >= 0 ? '+' : '−';
  return `UTC${sign}${String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')}:${String(Math.abs(offset) % 60).padStart(2, '0')}`;
}

const moodNoteDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export function moodNoteDateLabel(entry: RatingEntry) {
  return moodNoteDate.format(new Date(`${entry.values.relevant_date}T12:00:00Z`));
}

export function savedMoodSummary({ ai_summary, values }: RatingEntry) {
  const summary = ai_summary?.status === 'ready' ? ai_summary.text.trim() : '';
  if (!summary) return null;
  const mood = values.mood_value == null ? values.mood_label : `${values.mood_value}/10`;
  const normalize = (value: string) => value.toLowerCase().replace(/\s+out of\s+/g, '/').replace(/[\s:]/g, '').replace(/[.!?]$/, '');
  const ratings = [...otherMeasures(values), ...(mood ? [mood, `Mood ${mood}`] : [])].map(normalize);
  return summary.split('·').every(part => ratings.includes(normalize(part))) ? null : summary;
}

export function savedMoodFeelings(values: RatingEntryValues) {
  return [...(values.feelings ?? []), values.custom_feeling?.trim()].filter(Boolean).join(', ');
}

export function savedMoodNotes(values: RatingEntryValues) {
  const context = values.context?.trim();
  const notes = [
    { label: 'What was happening', text: context },
    ...(values.reflection_answers ?? []).map(({ question, answer }) => ({
      label: question?.trim() || 'Reflection',
      text: !question && answer.trim() === context ? null : answer.trim(),
    })),
    { label: 'Thoughts', text: values.thoughts?.trim() },
    { label: 'What you did', text: values.actions_taken?.trim() },
  ];
  return notes.flatMap(({ label, text }) => text ? [{ label, text }] : []);
}
