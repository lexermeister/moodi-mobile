import type { TodoReminderRule } from '../reminders/reminderTypes';
import type { ActionSchedule } from './actionSchedule';
import { isCalendarDate } from '../journey/upcomingSessionDateTime.ts';
import { isSuggestedSchedule, type SuggestedSchedule } from './repeatSchedule.ts';

type TodoEvidence = {
  type: 'todo';
  title?: string | null;
  source_ids: string[];
  source_excerpt: string;
};

export type TodoCandidate = TodoEvidence & {
  id: string;
  state: 'review_ready';
  actor: 'client';
  exact_task: string;
  timing: string | null;
  suggested_schedule?: SuggestedSchedule | null;
};

export type TodoActionSettings = {
  exact_task: string;
  due_date: string | null;
  title?: string;
};

export type TodoOccurrenceCompletion = { local_date: string; completed_at: string };

export const todoOutcomeLabels = {
  completed: 'Completed',
  partly_completed: 'Partly completed',
  skipped: 'Not done',
} as const;

export type TodoOutcomeStatus = keyof typeof todoOutcomeLabels;
export type TodoOutcome = {
  id: string;
  outcome: TodoOutcomeStatus;
  relevant_date: string;
  occurrence_date: string | null;
  note: string | null;
  recorded_at: string;
};

export function latestTodoOutcome(action: TodoAction, occurrence: string | null) {
  return action.outcomes?.findLast(entry => entry.occurrence_date === occurrence);
}

export type TodoAction = TodoEvidence & {
  schedule?: ActionSchedule;
  time_required?: boolean;
  reminder?: TodoReminderRule;
  id: string;
  state: 'active';
  recording_id: string;
  candidate_id: string;
  transcript_version: string;
  agreed_timing: string | null;
  settings: TodoActionSettings;
  created_at: string;
  completed_at: string | null;
  outcomes?: TodoOutcome[];
  occurrence_completions?: TodoOccurrenceCompletion[];
  revision: number;
};

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isNullableText(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function hasTodoEvidence(value: unknown): value is TodoEvidence & Record<string, unknown> {
  return isObject(value) && value.type === 'todo' &&
    (value.title === undefined || isNullableText(value.title)) &&
    typeof value.source_excerpt === 'string' &&
    Array.isArray(value.source_ids) && value.source_ids.length > 0 &&
    value.source_ids.every(id => typeof id === 'string');
}

export function todoTitle(title: TodoEvidence['title'], description: string): string {
  if (title?.trim()) return title.trim();
  const text = description.trim().replace(/\s+/g, ' ').replace(/[.!?]$/, '');
  if (/^(?:\S+\s+){0,4}\S+$/.test(text) && text.length <= 44) return text;
  const excerpt = text.split(' ').slice(0, 5).join(' ');
  const prefix = excerpt.length > 43 ? excerpt.slice(0, 44).replace(/\s+\S*$/, '') : excerpt;
  const short = prefix.slice(0, 43).trimEnd();
  return `${short.replace(/(?:\s+(?:a|an|the|to|with|for|on|at|by|my|your))+$/i, '')}…`;
}

export function isTodoCandidate(value: unknown): value is TodoCandidate {
  return hasTodoEvidence(value) && typeof value.id === 'string' &&
    value.state === 'review_ready' && value.actor === 'client' &&
    typeof value.exact_task === 'string' && isNullableText(value.timing) &&
    (value.suggested_schedule == null || isSuggestedSchedule(value.suggested_schedule));
}

export function isTodoAction(value: unknown): value is TodoAction {
  return hasTodoEvidence(value) && typeof value.id === 'string' && value.state === 'active' &&
    typeof value.recording_id === 'string' && typeof value.candidate_id === 'string' &&
    typeof value.transcript_version === 'string' && isNullableText(value.agreed_timing) &&
    typeof value.created_at === 'string' && isNullableText(value.completed_at) &&
    (value.occurrence_completions === undefined || (Array.isArray(value.occurrence_completions) &&
      value.occurrence_completions.every(entry => isObject(entry) && isCalendarDate(entry.local_date) &&
        typeof entry.completed_at === 'string' && Number.isFinite(Date.parse(entry.completed_at))))) &&
    (value.outcomes === undefined || (Array.isArray(value.outcomes) && value.outcomes.every(entry =>
      isObject(entry) && typeof entry.id === 'string' &&
      (entry.outcome === 'completed' || entry.outcome === 'partly_completed' || entry.outcome === 'skipped') &&
      isCalendarDate(entry.relevant_date) &&
      (entry.occurrence_date === null || entry.occurrence_date === entry.relevant_date) &&
      isNullableText(entry.note) && typeof entry.recorded_at === 'string' &&
      Number.isFinite(Date.parse(entry.recorded_at))))) &&
    typeof value.revision === 'number' && isObject(value.settings) &&
    typeof value.settings.exact_task === 'string' &&
    (value.settings.due_date === null || isCalendarDate(value.settings.due_date));
}
