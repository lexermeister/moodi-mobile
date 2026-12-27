import type { RatingEntryValues } from '../actions/actionTypes';
import { breathingRounds, breathResult } from '../actions/boxBreathing.ts';
import { otherMeasures } from '../actions/moodMeasures.ts';
import { formatMoodOpening } from '../actions/moodPreparationDomain.ts';
import type { MoodStep } from '../actions/moodWizardDomain';
import { measuredLabel } from '../actions/practiceFlowDomain.ts';
import type { PracticeAttemptData, PracticeSettings } from '../actions/practiceTypes';
import type { TodoOutcomeStatus } from '../actions/todoTypes';
import type { WaveLine } from './waveConversation';
import { dayLabel, type WaveReceipt } from './waveReceipt.ts';

export const moodiLine = (text: string): WaveLine => ({ role: 'assistant', text, checkIn: true, seen: true });
export const personLine = (text: string): WaveLine => ({ role: 'user', text, checkIn: true, seen: true });

/** An outcome the person checked and saved, with the note they gave it. */
export const answeredWith = (outcome: string, note?: string | null) => personLine(note?.trim() ? `${outcome}. ${note.trim()}` : outcome);

/** What was said in a mood check-in up to `step`. The last line is the question its control answers, except in a reflection. */
export function moodLines(values: RatingEntryValues, { introduction, prompt, ratings, step, timeZone }: {
  introduction?: string | null; prompt: string; ratings: readonly { label: string }[]; step: MoodStep; timeZone: string;
}): WaveLine[] {
  const lines: WaveLine[] = [];
  // Written for this check-in from the plan, or fixed safety wording. Either way it stays in view above the question.
  if (introduction) lines.push(moodiLine(formatMoodOpening(introduction, timeZone)));
  const day = dayLabel(values.relevant_date);
  if (day !== 'Today') lines.push(moodiLine(`This is for ${day === 'Yesterday' ? 'yesterday' : day}.`));
  // Moodi's own question is ordinary chat, so typing an answer to it still makes sense to the server.
  lines.push({ role: 'assistant', text: prompt, seen: true });
  if (step === 'mood') return lines;
  lines.push(personLine(values.mood_label ?? `${values.mood_value}/10`));
  if (ratings.length) {
    lines.push(moodiLine(ratings.length === 1 ? `How was your ${ratings[0].label.toLowerCase()}?` : 'Want to rate these too?'));
    if (step === 'additional_ratings') return lines;
    lines.push(personLine(otherMeasures(values).join(' · ') || 'Skip'));
  }
  for (const { question, answer } of values.reflection_answers ?? []) {
    if (question) lines.push(moodiLine(formatMoodOpening(question, timeZone)));
    lines.push(personLine(answer));
  }
  return lines;
}

/** The practice inside a sentence: “box breathing”. A name like “PMR” keeps its capitals. */
export function spokenPractice({ technique }: Pick<PracticeSettings, 'technique'>, breathing: boolean) {
  return technique?.trim().replace(/^[A-Z](?=[a-z])/, first => first.toLowerCase()) || (breathing ? 'breathing practice' : 'relaxation practice');
}
/** Names the agreed practice and its length, and nothing the plan does not say. */
export function practiceOpening({ technique, duration_minutes: minutes }: Pick<PracticeSettings, 'technique' | 'duration_minutes'>, breathing: boolean) {
  const name = spokenPractice({ technique }, breathing);
  return `Your plan has ${minutes === null ? name : `${minutesLabel(minutes)} of ${name}`}. Start when you’re ready.`;
}
const minutesLabel = (minutes: number) => minutes === 0.5 ? 'half a minute' : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;

/** After practising with Moodi it says what the timer measured. Otherwise it only asks. Later edits do not change it. */
export function practiceQuestion({ timer_used: timed, timer_elapsed_seconds: seconds }: Pick<PracticeAttemptData, 'timer_used' | 'timer_elapsed_seconds'>,
  agreedMinutes: number | null, breathing: boolean) {
  if (!timed || !seconds) return 'How did it go?';
  const { outcome, minutes } = breathResult(seconds * 1000, breathingRounds(agreedMinutes), agreedMinutes);
  // Only the breathing guide has an end to reach. A plain timer just ran for a while.
  return breathing && outcome === 'completed' ? `That’s ${minutesLabel(minutes)} done. How was it?`
    : `You did ${measuredLabel(seconds)}. How was it?`;
}

/** A partial outcome can still change, so Moodi says what it has. */
export function todoQuestion(title: string, recorded?: TodoOutcomeStatus) {
  return recorded === 'partly_completed' ? `You partly completed “${title}”. How is it now?`
    : recorded === 'skipped' ? `“${title}” wasn’t done last time. How is it now?` : `How did it go with “${title}”?`;
}

/** Ends a check-in in the chat. The green receipt needs the stored record, so it can only be passed in. */
export function savedLine(text: string, receipt: WaveReceipt | null): WaveLine {
  return { role: 'assistant', text, receipt };
}
/** Ends one that saved nothing new. It mentions a draft only once that draft is stored. */
export function leftLine(draftStored: boolean): WaveLine {
  return { role: 'assistant', text: draftStored ? 'Okay. I’ve kept your draft for later.' : 'Okay, not now.' };
}
