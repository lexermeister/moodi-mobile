import type { ActionKind } from '@/ui/ActionIcon';
import { calendarDateValue, isCalendarDate, isSessionStarting, localCalendarDate, type UpcomingSessionDraft } from '../journey/upcomingSessionDateTime.ts';

export type WaveSuggestionTarget = { kind: 'record' | 'review' | 'prepare' } | { kind: ActionKind; id: string };
export type WaveSuggestion = {
  id: string;
  target: WaveSuggestionTarget;
  icon: ActionKind | 'recording' | 'session' | 'prepare';
  label: string;
  detail?: string;
};

export type WaveSuggestionState = {
  now: Date;
  schedule: UpcomingSessionDraft | null;
  /** Null until it is known. A review is never offered on a guess. */
  needsReview: boolean | null;
  mood: { id: string; draft: boolean }[];
  activities: { id: string; title: string; draft?: boolean }[];
  practices: { id: string; breathing: boolean; draft: boolean }[];
  todos: { id: string; title: string; overdue: boolean }[];
};

const suggestionLimit = 3;

function daysUntil(date: string, now: Date) {
  const today = localCalendarDate(calendarDateValue(now));
  return Math.round((localCalendarDate(date).getTime() - today.getTime()) / 86_400_000);
}

/** The next session as someone would say it, or null when it has passed or is over a week away. */
export function nextSessionDay(schedule: UpcomingSessionDraft | null, now: Date) {
  if (!schedule || !isCalendarDate(schedule.date)) return null;
  const days = daysUntil(schedule.date, now);
  if (days < 0 || days > 7) return null;
  if (days === 0 && schedule.time && new Date(`${schedule.date}T${schedule.time}:00`) <= now) return null;
  return { days, label: days === 0 ? 'Today' : days === 1 ? 'Tomorrow'
    : localCalendarDate(schedule.date).toLocaleDateString(undefined, { weekday: 'long' }) };
}

/** "Take a short walk" reads as "Log my short walk". Any other name is quoted as it was agreed. */
function logLabel(title: string) {
  const phrase = /^(?:take|have|do|go (?:for|on)) (?:a|an|my|the) (.+)$/i.exec(title.trim());
  return phrase ? `Log my ${phrase[1]}` : `Log “${title.trim()}”`;
}

/** A few things worth doing now, from saved actions, the schedule and review status only. */
export function waveSuggestions({ now, schedule, needsReview, mood, activities, practices, todos }: WaveSuggestionState): WaveSuggestion[] {
  const session = nextSessionDay(schedule, now);
  const prepare: WaveSuggestion[] = session ? [{ id: 'prepare', target: { kind: 'prepare' }, icon: 'prepare',
    label: 'Prepare for my next session', detail: session.label }] : [];
  const todoItems = (overdue: boolean) => todos.filter(item => item.overdue === overdue)
    .map((item): WaveSuggestion => ({ id: `todo:${item.id}`, target: { kind: 'todo', id: item.id }, icon: 'todo',
      label: logLabel(item.title) }));
  const moodItems = (draft: boolean) => mood.filter(item => item.draft === draft)
    .map((item): WaveSuggestion => ({ id: `mood:${item.id}`, target: { kind: 'mood', id: item.id }, icon: 'mood',
      label: draft ? 'Finish my mood check-in' : 'Record my mood' }));
  const activityItems = (draft: boolean) => activities.filter(item => Boolean(item.draft) === draft)
    .map((item): WaveSuggestion => ({ id: `activity:${item.id}`, target: { kind: 'activity', id: item.id }, icon: 'activity',
      label: draft ? `Resume “${item.title.trim()}”` : logLabel(item.title) }));
  const practiceItems = (draft: boolean) => practices.filter(item => item.draft === draft).map((item): WaveSuggestion => {
    const name = item.breathing ? 'breathing' : 'relaxation';
    return { id: `practice:${item.id}`, target: { kind: 'practice', id: item.id }, icon: 'practice',
      label: draft ? `Finish my ${name} check-in` : `Do my ${name} practice` };
  });
  const items: WaveSuggestion[] = [
    ...(isSessionStarting(schedule, now) ? [{ id: 'record', target: { kind: 'record' }, icon: 'recording',
      label: 'Record my session', detail: 'Now' } as const] : []),
    ...(needsReview ? [{ id: 'review', target: { kind: 'review' }, icon: 'session', label: 'Review my session' } as const] : []),
    ...(session?.days === 0 ? prepare : []),
    ...moodItems(true),
    ...activityItems(true),
    ...practiceItems(true),
    ...moodItems(false),
    ...todoItems(true),
    ...activityItems(false),
    ...practiceItems(false),
    ...todoItems(false),
  ];
  // Tomorrow's session keeps the last place. A later one only uses a place that is free.
  const later = session?.days ? prepare : [];
  const shown = [...items.slice(0, session?.days === 1 ? suggestionLimit - 1 : suggestionLimit), ...later].slice(0, suggestionLimit);
  return shown.length ? shown
    : [{ id: 'record', target: { kind: 'record' }, icon: 'recording', label: 'Record a session' }];
}
