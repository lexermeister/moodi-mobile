import type { RatingEntry, RatingEntryValues } from './actionTypes';
import { otherMeasures } from './moodMeasures.ts';
import { formatMoodOpening } from './moodPreparationDomain.ts';
import { appNow } from '../demo/appClock.ts';
import { moodCrisisSupport } from '../shell/crisisActions.ts';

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

export function savedMoodSummary({ ai_summary, values }: Pick<RatingEntry, 'ai_summary' | 'values'>) {
  const summary = ai_summary?.status === 'ready' && !moodCrisisSupport(ai_summary.support, ai_summary.text)
    ? ai_summary.text.trim() : '';
  if (!summary) return null;
  const mood = values.mood_value == null ? values.mood_label : `${values.mood_value}/10`;
  const normalize = (value: string) => value.toLowerCase().replace(/\s+out of\s+/g, '/').replace(/[\s:]/g, '').replace(/[.!?]$/, '');
  const ratings = [...otherMeasures(values), ...(mood ? [mood, `Mood ${mood}`] : [])].map(normalize);
  return summary.split('·').every(part => ratings.includes(normalize(part))) ? null : summary;
}

export function savedMoodFeelings(values: RatingEntryValues) {
  return [...(values.feelings ?? []), values.custom_feeling?.trim()].filter(Boolean).join(', ');
}

const SHORT_LENGTH = 240;
const oneLine = (text: string) => text.trim().replace(/\s+/g, ' ');
const plain = (text: string) => oneLine(text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')) || oneLine(text);
const within = (text: string, whole: string) => ` ${plain(whole)} `.includes(` ${plain(text)} `);

function shortened(text: string) {
  const chars = [...text];
  if (chars.length <= SHORT_LENGTH) return text;
  const start = chars.slice(0, SHORT_LENGTH - 1).join('');
  const space = start.lastIndexOf(' ');
  return `${(space > start.length / 2 ? start.slice(0, space) : start).replace(/[\s.,;:]+$/, '')}…`;
}

/** The person's own words, for when Moodi has no summary of them. */
function ownWords(values: RatingEntryValues) {
  const said = [values.context, ...(values.reflection_answers ?? []).map(item => item.answer), values.thoughts, values.actions_taken]
    .flatMap(text => text?.trim() ? [oneLine(text)] : []);
  const words = [...new Set(said)];
  if (!words.length) return savedMoodFeelings(values) || null;
  return shortened(words.map((text, index) => index < words.length - 1 && !/[.!?…。！？]$/.test(text) ? `${text}.` : text).join(' '));
}

/**
 * What a check-in shows about itself. The guided review, the chat and Journey all take it from here: one summary, a note
 * only when the person wrote one that says something else, and the questions and answers for whoever wants to open them.
 */
export function moodCheckInView(entry: Pick<RatingEntry, 'values' | 'ai_summary' | 'ai_reflection' | 'check_in_time_zone'>,
  timeZone = entry.check_in_time_zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, now = appNow()) {
  const { values, ai_reflection } = entry;
  const dated = (text: string) => formatMoodOpening(text.trim(), timeZone, now);
  const saved = savedMoodSummary(entry);
  const summary = saved ? dated(saved) : ownWords(values);

  const answers = values.reflection_answers ?? [];
  const context = values.context?.trim();
  const feelings = savedMoodFeelings(values);
  const conversation = [
    { label: 'What was happening', text: context },
    ...answers.map(({ question, answer }) => ({
      label: question ? dated(question) : 'Reflection',
      text: !question && answer.trim() === context ? null : answer.trim(),
    })),
    { label: 'Thoughts', text: values.thoughts?.trim() },
    { label: 'What you did', text: values.actions_taken?.trim() },
    { label: 'Feelings', text: feelings && values.feeling_intensity != null ? `${feelings} · ${values.feeling_intensity}/10` : feelings },
  ].flatMap(({ label, text }) => text ? [{ label, text }] : []);

  // Moodi used to suggest a note, which said the summary over again. One that was kept is still here, but not beside it.
  const reply = ai_reflection?.reply;
  const kept = values.session_note?.trim();
  const suggested = Boolean(kept && reply?.kind === 'note' && plain(reply.text) === plain(kept));
  if (kept && suggested && !conversation.some(turn => within(kept, turn.text))) {
    conversation.push({ label: 'Note Moodi suggested', text: dated(kept) });
  }
  const repeats = conversation.length === 1 && !answers.some(item => item.question) && !suggested &&
    oneLine(conversation[0].text) === summary;
  return {
    summary,
    note: kept && !suggested && !(summary && within(kept, summary)) ? dated(kept) : null,
    conversation: repeats ? [] : conversation,
  };
}
