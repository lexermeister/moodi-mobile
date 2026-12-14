import type { PracticeAttempt } from '../actions/practiceTypes';
import type { RatingEntry } from '../actions/actionTypes';
import type { ActivityAttempt } from '../actions/activityTypes';
import type { TodoAction } from '../actions/todoTypes';
import type { RecordingMetadata } from '../recordings/recordingStorage';

export type JourneyActionEntry =
  | { kind: 'mood'; id: string; occurredAt: string; entry: RatingEntry }
  | { kind: 'practice'; id: string; occurredAt: string; attempt: PracticeAttempt }
  | { kind: 'activity'; id: string; occurredAt: string; attempt: ActivityAttempt }
  | { kind: 'todo'; id: string; occurredAt: string; action: TodoAction };

export type JourneyMoodEntry = Extract<JourneyActionEntry, { kind: 'mood' }>;

export function recordedThoughtsInPeriod(entries: readonly JourneyActionEntry[]): JourneyMoodEntry[] {
  return entries.filter((item): item is JourneyMoodEntry =>
    item.kind === 'mood' && Boolean(item.entry.values.session_note?.trim()));
}

export function activityAttemptTime(attempt: Pick<ActivityAttempt, 'history' | 'updated_at'>): string {
  const firstConfirmed = attempt.history.find(version => {
    if (!version || typeof version !== 'object') return false;
    const saved = version as { status?: unknown; saved_at?: unknown };
    return saved.status === 'confirmed' && typeof saved.saved_at === 'string';
  }) as { saved_at: string } | undefined;
  return firstConfirmed?.saved_at ?? attempt.updated_at;
}

export function completedActionTimeline(sessions: RecordingMetadata[], moodEntries: RatingEntry[],
  activityAttempts: ActivityAttempt[], practiceAttempts: PracticeAttempt[] = [], todos: TodoAction[] = []): JourneyActionEntry[][] {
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
  const completedTodos: JourneyActionEntry[] = todos.flatMap(action => action.completed_at
    ? [{ kind: 'todo', id: `todo:${action.id}`, occurredAt: action.completed_at, action }] : []);
  const confirmed = [...mood, ...activities, ...practices, ...completedTodos].sort((left, right) =>
    Date.parse(right.occurredAt) - Date.parse(left.occurredAt) || right.id.localeCompare(left.id));
  for (const entry of confirmed) {
    const instant = Date.parse(entry.occurredAt);
    const index = sessions.findIndex(session => instant >= Date.parse(session.createdAt));
    groups[index < 0 ? sessions.length : index].push(entry);
  }
  return groups;
}
