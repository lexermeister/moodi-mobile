import assert from 'node:assert/strict';
import test from 'node:test';
import { waveSuggestions } from '../src/features/shell/waveSuggestions.ts';

const now = new Date('2026-12-25T10:00:00');
const nothing = { now, schedule: null, needsReview: false, mood: [], activities: [], practices: [], todos: [] };
const suggest = state => waveSuggestions({ ...nothing, ...state });
const labels = state => suggest(state).map(item => item.label);
const mood = (id = 'mood-1', status = 'due') => ({ id, status });
const activity = (title, id = 'activity-1') => ({ id, title, status: 'due' });
const practice = (breathing = true, status = 'due') => ({ id: 'practice-1', breathing, status });
const todo = (title, status = 'due', id = 'todo-1') => ({ id, title, status });

test('nothing waiting offers recording only', () => {
  assert.deepEqual(suggest({}), [{ id: 'record', target: { kind: 'record' }, icon: 'recording', label: 'Record a session' }]);
});

test('at most three suggestions, and each points at one real action', () => {
  const items = suggest({ mood: [mood()], activities: [activity('Take a five-minute walk')], practices: [practice()],
    todos: [todo('Send the form')] });
  assert.equal(items.length, 3);
  assert.deepEqual(items.map(item => item.target), [
    { kind: 'mood', id: 'mood-1' }, { kind: 'activity', id: 'activity-1' }, { kind: 'practice', id: 'practice-1' }]);
  assert.equal(new Set(items.map(item => item.id)).size, 3);
});

test('labels use the agreed name and stay natural', () => {
  assert.deepEqual(labels({ mood: [mood()] }), ['Record my mood']);
  assert.deepEqual(labels({ mood: [mood('m', 'draft')] }), ['Finish my mood check-in']);
  assert.deepEqual(labels({ activities: [activity('Take a five-minute walk')] }), ['Log my five-minute walk']);
  assert.deepEqual(labels({ activities: [activity('Gardening')] }), ['Log “Gardening”']);
  assert.deepEqual(labels({ activities: [activity('Take care of the plants')] }), ['Log “Take care of the plants”']);
  assert.deepEqual(labels({ practices: [practice()] }), ['Do my breathing practice']);
  assert.deepEqual(labels({ practices: [practice(false)] }), ['Do my relaxation practice']);
  assert.deepEqual(labels({ practices: [practice(true, 'draft')] }), ['Finish my breathing check-in']);
  assert.deepEqual(labels({ todos: [todo('Send the form')] }), ['Log “Send the form”']);
});

test('a session that is starting comes first', () => {
  const items = suggest({ schedule: { date: '2026-12-25', time: '09:55' }, needsReview: true, mood: [mood()] });
  assert.deepEqual(items.map(item => item.label), ['Record my session', 'Review my session', 'Record my mood']);
  assert.equal(items[0].detail, 'Now');
});

test('a waiting review is offered only once it is known', () => {
  assert.deepEqual(labels({ needsReview: null }), ['Record a session']);
  assert.deepEqual(labels({ needsReview: true }), ['Review my session']);
});

test('preparing is offered before a session that is close, and says when it is', () => {
  const prepare = date => suggest({ schedule: { date, time: '14:00' } })[0];
  assert.deepEqual([prepare('2026-12-25').label, prepare('2026-12-25').detail], ['Prepare for my next session', 'Today']);
  assert.equal(prepare('2026-12-26').detail, 'Tomorrow');
  assert.equal(prepare('2026-12-29').detail, 'Tuesday');
  assert.equal(prepare('2027-01-20').label, 'Record a session');
  assert.equal(prepare('2026-12-24').label, 'Record a session');
  assert.equal(suggest({ schedule: { date: '2026-12-25', time: '09:00' } })[0].label, 'Record a session');
});

test('a session today comes before check-ins, one tomorrow always keeps a place, a later one goes last', () => {
  const due = { mood: [mood()], activities: [activity('Gardening')], practices: [practice()] };
  assert.deepEqual(labels({ ...due, schedule: { date: '2026-12-25', time: '14:00' } }),
    ['Prepare for my next session', 'Record my mood', 'Log “Gardening”']);
  assert.deepEqual(labels({ ...due, schedule: { date: '2026-12-26', time: '14:00' } }),
    ['Record my mood', 'Log “Gardening”', 'Prepare for my next session']);
  assert.deepEqual(labels({ ...due, schedule: { date: '2026-12-30', time: '14:00' } }),
    ['Record my mood', 'Log “Gardening”', 'Do my breathing practice']);
  assert.deepEqual(labels({ schedule: { date: '2026-12-30', time: null }, mood: [mood()] }),
    ['Record my mood', 'Prepare for my next session']);
});

test('overdue to-dos come before activities, and the rest after them', () => {
  assert.deepEqual(labels({ activities: [activity('Gardening')], todos: [todo('Call the clinic', 'due', 'a'), todo('Send the form', 'overdue', 'b')] }),
    ['Log “Send the form”', 'Log “Gardening”', 'Log “Call the clinic”']);
});

test('drafts and due work take priority over things planned for later today', () => {
  const items = suggest({ mood: [{ ...mood('m', 'early'), detail: '9:00 PM' }], activities: [activity('Gardening')],
    practices: [practice(true, 'draft')], todos: [{ ...todo('Call the clinic', 'early'), detail: '9:30 PM' }] });
  assert.deepEqual(items.map(({ label, detail }) => [label, detail]), [
    ['Finish my breathing check-in', undefined], ['Log “Gardening”', undefined], ['Record my mood', '9:00 PM'],
  ]);
});
