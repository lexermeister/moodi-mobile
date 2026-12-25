import assert from 'node:assert/strict';
import test from 'node:test';
import { activityAttemptTime, completedActionTimeline, hasRecordedThought } from '../src/features/journey/completedActionTimeline.ts';

const session = (id, createdAt) => ({ id, createdAt });
const mood = (id, entry_time, status = 'confirmed', mood_value = 0) => ({ id, status, updated_at: entry_time,
  values: { entry_time, mood_value } });
const activity = (id, updated_at, outcome = 'completed', status = 'confirmed', history = []) => ({
  id, updated_at, status, outcome, history, selection: { label: 'Draw' },
});

test('places mood and activity check-ins together around sessions', () => {
  const sessions = [session('recent', '2026-11-16T14:00:00Z'), session('past', '2026-11-06T16:30:00Z')];
  const groups = completedActionTimeline(sessions, [
    mood('mood-after', '2026-11-16T15:00:00Z'),
    mood('mood-before', '2026-11-05T09:00:00Z'),
    mood('draft', '2026-11-17T09:00:00Z', 'draft'),
    mood('unrated', '2026-11-17T09:00:00Z', 'confirmed', null),
  ], [
    activity('completed', '2026-11-16T16:00:00Z'),
    activity('partial', '2026-11-15T20:00:00Z', 'partly_completed'),
    activity('skipped', '2026-11-07T09:00:00Z', 'skipped'),
    activity('draft', '2026-11-18T09:00:00Z', null, 'draft'),
  ]);
  assert.deepEqual(groups.map(group => group.map(row => row.id)), [
    ['activity:completed', 'mood:mood-after'], ['activity:partial', 'activity:skipped'], ['mood:mood-before'],
  ]);
});

test('an amendment keeps the original confirmation date in Journey', () => {
  const amended = activity('one', '2026-11-20T10:00:00Z', 'completed', 'confirmed', [
    { status: 'draft', saved_at: '2026-11-10T10:00:00Z' },
    { status: 'confirmed', saved_at: '2026-11-11T10:00:00Z' },
  ]);
  assert.equal(activityAttemptTime(amended), '2026-11-11T10:00:00Z');
  assert.deepEqual(completedActionTimeline([], [], [amended])[0].map(row => row.id), ['activity:one']);
});

test('completed to-dos are grouped by completion time alongside other recorded actions', () => {
  const sessions = [session('recent', '2026-11-16T14:00:00Z'), session('past', '2026-11-06T16:30:00Z')];
  const todos = [
    { id: 'done', created_at: '2026-11-06T16:30:00Z', completed_at: '2026-11-17T09:00:00Z' },
    { id: 'earlier', created_at: '2026-11-06T16:30:00Z', completed_at: '2026-11-15T09:00:00Z' },
    { id: 'open', created_at: '2026-11-17T09:00:00Z', completed_at: null },
  ];
  const groups = completedActionTimeline(sessions, [mood('check-in', '2026-11-16T15:00:00Z')], [], [], todos);
  assert.deepEqual(groups.map(group => group.map(row => row.id)), [
    ['todo:done', 'mood:check-in'], ['todo:earlier'], [],
  ]);
  assert.equal(groups[0][0].action, todos[0]);
});


function withThought(entry, note) {
  return { ...entry, values: { ...entry.values, session_note: note } };
}

test('a newer session moves a thought into the interval between the recordings', () => {
  const earlier = session('earlier', '2026-11-25T10:00:00Z');
  const later = session('later', '2026-11-29T15:00:00Z');
  const checkIn = {
    ...withThought(mood('thought', '2026-11-27T16:00:00Z'), 'A walk helped.'),
    confirmed_at: '2026-11-30T11:00:00Z',
  };
  const before = completedActionTimeline([earlier], [checkIn], []).map(group => group.filter(hasRecordedThought));
  const after = completedActionTimeline([later, earlier], [checkIn], []).map(group => group.filter(hasRecordedThought));
  assert.deepEqual(before.map(items => items.map(item => item.entry.id)), [['thought'], []]);
  assert.deepEqual(after.map(items => items.map(item => item.entry.id)), [[], ['thought'], []]);
  assert.equal(after[1][0].entry, checkIn);
});

test('timeline thoughts show only marked notes from confirmed check-ins, newest first within a period', () => {
  const sessions = [session('newer', '2026-11-29T10:00:00Z'), session('older', '2026-11-25T10:00:00Z')];
  const moodEntries = [
    withThought(mood('before', '2026-11-24T12:00:00Z'), 'Before the first session.'),
    withThought(mood('after', '2026-11-29T14:00:00Z'), 'After the latest session.'),
    withThought(mood('earlier-thought', '2026-11-26T14:00:00Z'), 'First in this period.'),
    withThought(mood('later-thought', '2026-11-28T14:00:00Z'), 'Latest in this period.'),
    withThought(mood('draft', '2026-11-28T16:00:00Z', 'draft'), 'Still a draft.'),
    withThought(mood('blank', '2026-11-28T15:00:00Z'), ' '),
    { ...mood('proposal', '2026-11-27T14:00:00Z'), ai_reflection: { reply: { kind: 'note', text: 'AI proposal.' } } },
  ];
  const thoughts = completedActionTimeline(sessions, moodEntries, []).map(group => group.filter(hasRecordedThought));
  assert.deepEqual(thoughts.map(items => items.map(item => item.entry.id)), [
    ['after'], ['later-thought', 'earlier-thought'], ['before'],
  ]);
});

test('a session imported later keeps what followed its own day above it', () => {
  // Held on the 23rd, imported on the 25th. The check-in on the 24th came after the session.
  const imported = { ...session('imported', '2026-12-25T12:00:00'), sessionDate: '2026-12-23' };
  const rows = [mood('same-day', '2026-12-23T21:00:00'), mood('day-after', '2026-12-24T21:00:00')];
  assert.deepEqual(completedActionTimeline([imported], rows, []).map(group => group.map(row => row.id)),
    [['mood:day-after'], ['mood:same-day']]);
  // Recorded and saved the same day: the moment it was saved still decides.
  const recorded = { ...session('recorded', '2026-12-23T15:00:00'), sessionDate: '2026-12-23' };
  assert.deepEqual(completedActionTimeline([recorded], rows, []).map(group => group.map(row => row.id)),
    [['mood:day-after', 'mood:same-day'], []]);
});


test('each repeating To-do occurrence gets its own Journey entry and keeps its relevant day', () => {
  const records = [
    { local_date: '2027-01-04', completed_at: '2027-01-03T21:30:00Z' },
    { local_date: '2027-01-05', completed_at: '2027-01-05T12:30:00Z' },
  ];
  const action = { id: 'repeat', completed_at: null, occurrence_completions: records };
  const rows = completedActionTimeline([], [], [], [], [action])[0];
  assert.deepEqual(rows.map(row => row.id), ['todo:repeat:2027-01-05', 'todo:repeat:2027-01-04']);
  assert.equal(rows[1].occurrenceDate, '2027-01-04');
  // Converting to one-off on an already-completed date must not duplicate the log.
  assert.equal(completedActionTimeline([], [], [], [], [{ ...action, completed_at: records[1].completed_at }])[0].length, 2);
});

test('a To-do has one Journey card per occurrence and retains earlier notes after completion', () => {
  const partial = {
    id: 'partial', outcome: 'partly_completed', relevant_date: '2026-11-21', occurrence_date: '2026-11-21',
    recorded_at: '2026-11-21T11:00:00Z', note: 'I wrote a draft.',
  };
  const done = { ...partial, id: 'done', outcome: 'completed', recorded_at: '2026-11-21T13:00:00Z', note: null };
  const skipped = {
    id: 'skipped', outcome: 'skipped', relevant_date: '2026-11-22', occurrence_date: '2026-11-22',
    recorded_at: '2026-11-22T11:00:00Z', note: null,
  };
  const todo = {
    id: 'reports', completed_at: null, outcomes: [partial, done, skipped],
    occurrence_completions: [
      { local_date: '2026-11-21', completed_at: done.recorded_at },
      { local_date: '2026-11-20', completed_at: '2026-11-20T11:00:00Z' },
    ],
  };
  const [group] = completedActionTimeline([], [], [], [], [todo]);
  assert.deepEqual(group.map(item => [item.occurrenceDate, item.reports?.at(-1).outcome]), [
    ['2026-11-22', 'skipped'], ['2026-11-21', 'completed'], ['2026-11-20', undefined],
  ]);
  assert.deepEqual(group[1].reports, [partial, done]);
});
