import type { PracticeAttempt } from '../actions/practiceTypes';
import type { RatingEntry } from '../actions/actionTypes';
import type { ActivityAttempt } from '../actions/activityTypes';
import type { TodoAction, TodoOutcome } from '../actions/todoTypes';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { noteMoment, type JourneyNote } from './journeyNotes.ts';

export type JourneyActionEntry =
  | { kind: 'mood'; id: string; occurredAt: string; entry: RatingEntry }
  | { kind: 'practice'; id: string; occurredAt: string; attempt: PracticeAttempt }
  | { kind: 'activity'; id: string; occurredAt: string; attempt: ActivityAttempt }
  | { kind: 'todo'; id: string; occurredAt: string; action: TodoAction; occurrenceDate?: string; reports?: TodoOutcome[] }
  | { kind: 'note'; id: string; occurredAt: string; note: JourneyNote };

export function hasRecordedThought(item: JourneyActionEntry) {
  return item.kind === 'mood' && Boolean(item.entry.values.session_note?.trim());
}

export function activityAttemptTime(attempt: Pick<ActivityAttempt, 'history' | 'updated_at'>): string {
  const firstConfirmed = attempt.history.find(version => {
    if (!version || typeof version !== 'object') return false;
    const saved = version as { status?: unknown; saved_at?: unknown };
    return saved.status === 'confirmed' && typeof saved.saved_at === 'string';
  }) as { saved_at: string } | undefined;
  return firstConfirmed?.saved_at ?? attempt.updated_at;
}

/**
 * When a session splits the rail. A session imported later still belongs to its own day,
 * so what followed that day is not filed as earlier activity.
 */
function sessionBoundary({ createdAt, sessionDate }: RecordingMetadata) {
  const saved = Date.parse(createdAt);
  const dayEnd = sessionDate ? Date.parse(`${sessionDate}T23:59:59.999`) : NaN;
  return Number.isNaN(dayEnd) ? saved : Math.min(saved, dayEnd);
}

export function completedActionTimeline(sessions: RecordingMetadata[], moodEntries: RatingEntry[],
  activityAttempts: ActivityAttempt[], practiceAttempts: PracticeAttempt[] = [], todos: TodoAction[] = [],
  notes: JourneyNote[] = []): JourneyActionEntry[][] {
  const groups: JourneyActionEntry[][] = Array.from({ length: sessions.length + 1 }, () => []);
  const mood: JourneyActionEntry[] = moodEntries
    .filter(entry => entry.status === 'confirmed' && entry.values.mood_value !== null)
    .map(entry => ({ kind: 'mood', id: `mood:${entry.id}`, occurredAt: entry.values.entry_time, entry }));
  const activities: JourneyActionEntry[] = activityAttempts
    .filter(attempt => attempt.status === 'confirmed' && attempt.outcome !== null)
    .map(attempt => ({ kind: 'activity', id: `activity:${attempt.id}`,
      occurredAt: activityAttemptTime(attempt), attempt }));
  const practices: JourneyActionEntry[] = practiceAttempts
    .filter(attempt => attempt.status === 'confirmed' && attempt.outcome !== null)
    .map(attempt => ({ kind: 'practice', id: `practice:${attempt.id}`, occurredAt: activityAttemptTime(attempt), attempt }));
  const recordedTodos: JourneyActionEntry[] = todos.flatMap(action => {
    const reports = new Map<string | null, TodoOutcome[]>();
    for (const entry of action.outcomes ?? []) {
      const history = reports.get(entry.occurrence_date);
      if (history) history.push(entry);
      else reports.set(entry.occurrence_date, [entry]);
    }
    const reportedCompletions = new Set(action.outcomes?.filter(entry => entry.outcome === 'completed')
      .map(entry => entry.recorded_at));
    const entries: JourneyActionEntry[] = [...reports].map(([day, history]) => ({
      kind: 'todo', id: day ? `todo:${action.id}:${day}` : `todo:${action.id}`,
      occurredAt: history[history.length - 1].recorded_at, action, occurrenceDate: day ?? undefined, reports: history,
    }));
    for (const entry of action.occurrence_completions ?? []) {
      if (!reportedCompletions.has(entry.completed_at) && !reports.has(entry.local_date)) {
        entries.push({ kind: 'todo', id: `todo:${action.id}:${entry.local_date}`, occurredAt: entry.completed_at,
          action, occurrenceDate: entry.local_date });
      }
    }
    if (action.completed_at && !reports.has(null) && !reportedCompletions.has(action.completed_at) &&
      !action.occurrence_completions?.some(entry => entry.completed_at === action.completed_at)) {
      entries.push({ kind: 'todo', id: `todo:${action.id}`, occurredAt: action.completed_at, action });
    }
    return entries;
  });
  const kept: JourneyActionEntry[] = notes.map(note => ({ kind: 'note', id: `note:${note.id}`, occurredAt: noteMoment(note), note }));
  // Notes about the same earlier day share a moment, so the one written last comes first.
  const written = (item: JourneyActionEntry) => item.kind === 'note' ? Date.parse(item.note.created_at) : 0;
  const confirmed = [...mood, ...activities, ...practices, ...recordedTodos, ...kept].sort((left, right) =>
    Date.parse(right.occurredAt) - Date.parse(left.occurredAt) || written(right) - written(left) || right.id.localeCompare(left.id));
  for (const entry of confirmed) {
    const instant = Date.parse(entry.occurredAt);
    const index = sessions.findIndex(session => instant >= sessionBoundary(session));
    groups[index < 0 ? sessions.length : index].push(entry);
  }
  return groups;
}
