import assert from 'node:assert/strict';
import test from 'node:test';
import { attemptSuggestion, moodSuggestion, todoSuggestion, waveCheckInDay, waveCheckInDetail } from '../src/features/shell/waveCheckInEligibility.ts';
import { waveSuggestions } from '../src/features/shell/waveSuggestions.ts';

const now = new Date('2026-12-25T16:00:00Z');
const date = '2026-12-25';
const schedule = { date, time: '09:00', time_zone: 'UTC', repeat: null, alert: 'off', end_date: null };
const activity = { schedule, revision: 2, settings: { frequency: null, timing: null } };
const draft = { status: 'draft', relevant_date: date, created_at: now.toISOString(), action_revision: 2, outcome: null };
const todo = { completed_at: null, schedule, settings: { due_date: date } };

test('a concrete local occurrence is eligible both before and after its time, even with alerts off', () => {
  assert.equal(attemptSuggestion(activity, [], now), 'due');
  assert.equal(attemptSuggestion(activity, [], new Date('2026-12-25T09:00:00Z')), 'due');
  assert.equal(attemptSuggestion({ ...activity, schedule: { ...schedule, time: '18:00' } }, [], now), 'early');
  assert.equal(attemptSuggestion({ ...activity, schedule: { ...schedule, time_zone: 'Pacific/Honolulu' } }, [], now), 'early');
  for (const change of [{ date: '2026-12-26' }, { date: '2026-12-24' }, { date: null }]) {
    assert.equal(attemptSuggestion({ ...activity, schedule: { ...schedule, ...change } }, [], now), null);
  }
  assert.equal(attemptSuggestion({ ...activity, schedule: undefined }, [], now), null);
  const legacy = { ...activity, schedule: undefined, settings: { frequency: 'Every day', timing: null } };
  assert.equal(attemptSuggestion(legacy, [], now), 'due');
});

test('a draft is resumable only for the current day and action revision, and a confirmed outcome wins', () => {
  assert.equal(attemptSuggestion(activity, [draft], now), 'draft');
  assert.equal(attemptSuggestion(activity, [draft, { ...draft, status: 'confirmed', outcome: 'skipped' }], now), null);
  assert.equal(attemptSuggestion(activity, [{ ...draft, action_revision: 1 }], now), null);
  assert.equal(attemptSuggestion({ ...activity, schedule: undefined }, [{ ...draft, relevant_date: '2026-12-24' }], now), null);
  assert.equal(attemptSuggestion({ ...activity, schedule: { ...schedule, date: '2026-12-26' } }, [draft], now), null);
});

test('the suggestion day changes at midnight in the action zone', () => {
  const beforeMidnight = new Date('2026-12-26T09:59:59Z');
  const afterMidnight = new Date('2026-12-26T10:00:00Z');
  const localAction = { ...activity, schedule: { ...schedule, time_zone: 'Pacific/Honolulu', repeat: 'daily' } };
  const mood = { type: 'record_mood', settings: { preferred_time_zone: 'Pacific/Honolulu' } };
  for (const action of [localAction, mood]) {
    assert.equal(waveCheckInDay(action, beforeMidnight), '2026-12-25');
    assert.equal(waveCheckInDay(action, afterMidnight), '2026-12-26');
  }
  const yesterday = { ...draft, status: 'confirmed', outcome: 'completed' };
  assert.equal(attemptSuggestion(localAction, [yesterday], beforeMidnight), null);
  assert.equal(attemptSuggestion(localAction, [yesterday], afterMidnight), 'early');
});

test('to-dos need a current date and an occurrence with no saved outcome', () => {
  assert.equal(todoSuggestion(todo, now), 'due');
  assert.equal(todoSuggestion({ ...todo, schedule: { ...schedule, time: '18:00' } }, now), 'early');
  assert.equal(todoSuggestion({ ...todo, schedule: { ...schedule, date: '2026-12-24' } }, now), 'overdue');
  assert.equal(todoSuggestion({ ...todo, schedule: { ...schedule, date: '2026-12-01' } }, now), null);
  assert.equal(todoSuggestion({ ...todo, schedule: { ...schedule, date: '2026-12-26' } }, now), null);
  assert.equal(todoSuggestion({ ...todo, schedule: undefined, settings: { due_date: null } }, now), null);
  assert.equal(todoSuggestion({ ...todo, completed_at: now.toISOString() }, now), null);
  assert.equal(todoSuggestion({ ...todo, outcomes: [{ occurrence_date: null, outcome: 'partly_completed' }] }, now), null);
  const repeating = { ...todo, schedule: { ...schedule, repeat: 'daily' } };
  assert.equal(todoSuggestion({ ...repeating, occurrence_completions: [{ local_date: date }] }, now), null);
  assert.equal(todoSuggestion({ ...repeating, outcomes: [{ occurrence_date: '2026-12-24' }] }, now), 'due');
  const early = { ...repeating, schedule: { ...repeating.schedule, time: '18:00' } };
  assert.equal(todoSuggestion(early, now), 'early');
  assert.equal(todoSuggestion({ ...early, outcomes: [{ occurrence_date: date, outcome: 'skipped' }] }, now), null);
});

test('an undated mood action needs either a real draft or a saved legacy cadence', () => {
  const mood = { schedule: { ...schedule, date: null }, settings: { frequency: 'when needed' } };
  assert.equal(moodSuggestion(mood, false, now), null);
  assert.equal(moodSuggestion(mood, true, now), 'draft');
  assert.equal(moodSuggestion({ settings: { cadence: 'weekdays' } }, false, now), 'due');
});

test('mood suggestions use the approved plan clock and include a time only before it is due', () => {
  const mood = { type: 'record_mood', schedule: { ...schedule, time: '21:00' }, settings: {} };
  assert.equal(moodSuggestion(mood, false, now), 'early');
  assert.equal(moodSuggestion(mood, false, new Date('2026-12-25T21:00:00Z')), 'due');
  assert.equal(moodSuggestion({ ...mood, schedule: { ...mood.schedule, date: '2026-12-26' } }, false, now), null);
  assert.match(waveCheckInDetail(mood, 'early'), /9:00\sPM/);
  assert.equal(waveCheckInDetail(mood, 'due'), undefined);
  const legacy = { type: 'record_mood', settings: { cadence: 'daily', preferred_check_in_time: '09:00', preferred_time_zone: 'Pacific/Honolulu' } };
  assert.equal(moodSuggestion(legacy, false, now), 'early');
  assert.match(waveCheckInDetail(legacy, 'early'), /9:00\sAM/);
});

test('unfinished guided check-ins have priority over fresh work and tomorrow keeps a place', () => {
  const items = waveSuggestions({ now: new Date('2026-12-25T10:00:00'), schedule: { date: '2026-12-26', time: '14:00' },
    needsReview: false, mood: [{ id: 'mood', status: 'due' }],
    activities: [{ id: 'walk', title: 'Take a short walk', status: 'draft' }],
    practices: [{ id: 'practice', breathing: true, status: 'draft' }], todos: [{ id: 'form', title: 'Send the form', status: 'overdue' }],
  });
  assert.deepEqual(items.map(item => [item.target, item.label]), [
    [{ kind: 'activity', id: 'walk' }, 'Resume “Take a short walk”'],
    [{ kind: 'practice', id: 'practice' }, 'Finish my breathing check-in'],
    [{ kind: 'prepare' }, 'Prepare for my next session'],
  ]);
});
