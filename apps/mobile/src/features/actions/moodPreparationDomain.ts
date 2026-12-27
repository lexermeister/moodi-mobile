import { appNow } from '../demo/appClock.ts';
import { isCrisisSupport, type CrisisSupport } from '../shell/crisisActions.ts';

export type MoodQuestionTarget = 'mood' | 'energy' | 'sleep_quality' | 'motivation' | 'feelings' | 'intensity' | 'context' | 'thoughts' | 'actions_taken';

export type MoodQuestion = { target: MoodQuestionTarget; text: string; source_ids: string[] };

export type MoodOpening = {
  introduction: string;
  reflection_prompt: string | null;
  source_ids: string[];
  questions?: MoodQuestion[];
};

export type MoodPreparation = {
  status: 'pending' | 'ready' | 'unavailable';
  failure_reason?: 'not_configured' | 'timeout' | 'provider_error' | 'invalid_response' | 'context_error' | null;
  generation_id: string;
  started_at: string;
  generated_at: string | null;
  model: string;
  prompt_version: string;
  opening: MoodOpening | null;
  support?: CrisisSupport | null;
  sources: { id: string; kind: string; version: string; date: string | null }[];
};

export function isMoodPreparation(value: unknown): value is MoodPreparation {
  if (!value || typeof value !== 'object') return false;
  const data = value as Record<string, unknown>;
  if (!['pending', 'ready', 'unavailable'].includes(data.status as string) ||
    typeof data.generation_id !== 'string' || typeof data.started_at !== 'string' ||
    !(data.generated_at === null || typeof data.generated_at === 'string') ||
    typeof data.model !== 'string' || typeof data.prompt_version !== 'string' || !Array.isArray(data.sources)) return false;
  if (data.failure_reason != null && !['not_configured', 'timeout', 'provider_error', 'invalid_response', 'context_error'].includes(data.failure_reason as string)) return false;
  if (data.support != null && !isCrisisSupport(data.support)) return false;
  if (data.opening === null) return data.status !== 'ready';
  if (!data.opening || typeof data.opening !== 'object') return false;
  const opening = data.opening as Record<string, unknown>;
  return (data.status === 'ready' || data.status === 'pending') && typeof opening.introduction === 'string' &&
    (opening.reflection_prompt === null || typeof opening.reflection_prompt === 'string') &&
    Array.isArray(opening.source_ids) && opening.source_ids.every(id => typeof id === 'string') &&
    (opening.questions === undefined || (Array.isArray(opening.questions) && opening.questions.length <= 9 &&
      opening.questions.every(isMoodQuestion) && new Set(opening.questions.map(question => question.target)).size === opening.questions.length));
}

function isMoodQuestion(value: unknown): value is MoodQuestion {
  if (!value || typeof value !== 'object') return false;
  const question = value as Record<string, unknown>;
  return ['mood', 'energy', 'sleep_quality', 'motivation', 'feelings', 'intensity', 'context', 'thoughts', 'actions_taken'].includes(question.target as string) &&
    typeof question.text === 'string' && question.text.trim().length > 0 && question.text.length <= 400 &&
    Array.isArray(question.source_ids) && question.source_ids.every(id => typeof id === 'string');
}

export function moodQuestionText(preparation: MoodPreparation | null | undefined, target: MoodQuestionTarget,
  fallback: string, timeZone: string, now = appNow()) {
  const question = preparation?.status === 'ready' ? preparation.opening?.questions?.find(item => item.target === target) : null;
  return question ? formatMoodOpening(question.text, timeZone, now) : fallback;
}

export function contextualMoodQuestionText(preparation: MoodPreparation | null | undefined,
  target: MoodQuestionTarget, timeZone: string) {
  const question = preparation?.status === 'ready' ? preparation.opening?.questions?.find(item => item.target === target) : null;
  return question?.source_ids.length ? formatMoodOpening(question.text, timeZone) : null;
}

export function localMoodDate(timeZone: string, now = appNow()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (name: string) => parts.find(value => value.type === name)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function moodRatingQuestion(prompt: string | null | undefined, day: string, timeZone: string,
  todayFallback: string, now = appNow()) {
  const isToday = day === localMoodDate(timeZone, now);
  if (!prompt) return isToday ? todayFallback : 'How did you feel that day?';
  const question = formatMoodOpening(prompt, timeZone, now);
  // A saved present-tense question can be reopened after its day has passed.
  return isToday ? question : question.replace(/^How (?:do you feel|are you feeling)\b/i, 'How did you feel');
}

// Date labels can change with the viewing date without regenerating saved AI prose.
export function formatMoodOpening(text: string, timeZone: string, now = appNow()) {
  const today = localMoodDate(timeZone, now);
  const previousDay = new Date(`${today}T12:00:00Z`);
  previousDay.setUTCDate(previousDay.getUTCDate() - 1);
  const yesterday = previousDay.toISOString().slice(0, 10);
  return text.replace(/\{\{([dD])ate:(\d{4}-\d{2}-\d{2})\}\}/g, (_, initial: string, day: string) => {
    const label = day === today ? 'today' : day === yesterday ? 'yesterday' :
      new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'long', day: 'numeric',
        ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' as const } : {}) }).format(new Date(`${day}T12:00:00Z`));
    return initial === 'D' ? label.charAt(0).toUpperCase() + label.slice(1) : label;
  });
}
