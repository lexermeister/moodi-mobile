import type { RatingEntryValues } from './actionTypes';
import { isCrisisSupport, moodCrisisSupport, type CrisisSupport } from '../shell/crisisActions.ts';

export const MAX_REFLECTION_QUESTIONS = 5;
export const MOOD_SUMMARY_TIMEOUT_MS = 46_000;

export type MoodReflectionAnswer = {
  question_id: string | null;
  question: string | null;
  answer: string;
};

type MoodReflectionReply =
  | { kind: 'question' | 'note'; text: string }
  | { kind: 'finish'; text: null };

export type MoodReflection = {
  status: 'pending' | 'ready' | 'unavailable';
  generation_id: string;
  started_at: string;
  reply: MoodReflectionReply | null;
  support?: CrisisSupport | null;
};

export function isMoodReflectionAnswer(value: unknown): value is MoodReflectionAnswer {
  if (!value || typeof value !== 'object') return false;
  const answer = value as Record<string, unknown>;
  return typeof answer.answer === 'string' &&
    ((answer.question === null && answer.question_id === null) ||
      (typeof answer.question === 'string' && typeof answer.question_id === 'string'));
}

export function isMoodReflection(value: unknown): value is MoodReflection {
  if (!value || typeof value !== 'object') return false;
  const reflection = value as Record<string, unknown>;
  if (typeof reflection.generation_id !== 'string' || typeof reflection.started_at !== 'string') return false;
  if (reflection.support != null && !isCrisisSupport(reflection.support)) return false;
  if (reflection.status === 'pending' || reflection.status === 'unavailable') return reflection.reply === null;
  if (reflection.status !== 'ready' || !reflection.reply || typeof reflection.reply !== 'object') return false;
  const reply = reflection.reply as Record<string, unknown>;
  return reply.kind === 'finish' ? reply.text === null :
    (reply.kind === 'question' || reply.kind === 'note') && typeof reply.text === 'string' && reply.text.trim().length > 0;
}

export function hasMoodSummaryContent(values: RatingEntryValues) {
  return Boolean(values.reflection_answers?.length || values.feelings?.length ||
    values.custom_feeling?.trim() || values.context?.trim() || values.thoughts?.trim() ||
    values.actions_taken?.trim());
}

export function moodReflectionKey(values: RatingEntryValues) {
  return JSON.stringify([
    values.relevant_date, values.mood_value, values.mood_label, values.context, values.energy_value, values.sleep_quality_value,
    values.motivation_value, values.reflection_answers ?? [],
  ]);
}

export function captureReflectionDraft(values: RatingEntryValues, reflection?: MoodReflection | null): RatingEntryValues {
  const answer = values.reflection_draft?.trim();
  const next = { ...values, reflection_draft: null };
  const previous = values.reflection_answers ?? [];
  if (!answer || previous.length >= MAX_REFLECTION_QUESTIONS) return next;
  const question = reflection?.reply?.kind === 'question' && !moodCrisisSupport(reflection.support, reflection.reply.text)
    ? reflection.reply.text : null;
  return { ...next, reflection_answers: [...previous, {
    question_id: question ? reflection!.generation_id : null,
    question,
    answer,
  }] };
}
