import type { RatingEntry, RatingEntryValues } from './actionTypes';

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
  if (reflection.status === 'pending' || reflection.status === 'unavailable') return reflection.reply === null;
  if (reflection.status !== 'ready' || !reflection.reply || typeof reflection.reply !== 'object') return false;
  const reply = reflection.reply as Record<string, unknown>;
  return reply.kind === 'finish' ? reply.text === null :
    (reply.kind === 'question' || reply.kind === 'note') && typeof reply.text === 'string' && reply.text.trim().length > 0;
}

export function moodReflectionKey(values: RatingEntryValues) {
  return JSON.stringify([
    values.relevant_date, values.mood_value, values.energy_value, values.sleep_quality_value,
    values.motivation_value, values.reflection_answers ?? [],
  ]);
}

export function captureReflectionDraft(values: RatingEntryValues, reflection?: MoodReflection | null): RatingEntryValues {
  const answer = values.reflection_draft?.trim();
  const next = { ...values, reflection_draft: null };
  const previous = values.reflection_answers ?? [];
  if (!answer || previous.length >= 2) return next;
  const question = reflection?.reply?.kind === 'question' ? reflection.reply.text : null;
  return { ...next, reflection_answers: [...previous, {
    question_id: question ? reflection!.generation_id : null,
    question,
    answer,
  }] };
}

export function markedSessionEntries(confirmed: RatingEntry[]) {
  return confirmed.filter(entry => entry.status === 'confirmed' && entry.values.session_note?.trim())
    .sort((a, b) => b.values.relevant_date.localeCompare(a.values.relevant_date) || b.updated_at.localeCompare(a.updated_at));
}
