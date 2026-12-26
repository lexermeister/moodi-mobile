import assert from 'node:assert/strict';
import test from 'node:test';
import { findReminder, reminderReference } from '../src/features/reminders/reminderHandoff.ts';

const zone = 'Europe/Belgrade';
const now = new Date('2026-12-26T18:00:00Z');
const day = { local_date: '2026-12-26', time_zone: zone };
const card = (id, values = {}) => ({ id, action_id: `${id}-action`, text: 'Private words', context: 'Private reason',
  title: 'Private title', expires_at: '2026-12-26T23:00:00Z', ...values });
const latest = {
  session: { kind: 'session', id: 'session', text: 'Your next session is tomorrow.', context: 'Private reason', expires_at: '2026-12-27T10:00:00Z' },
  actions: [
    { kind: 'todo', card: card('once') },
    { kind: 'todo', card: card('todo', day) },
    { kind: 'activity', card: card('activity', day) },
    { kind: 'practice', card: card('practice', day) },
  ],
  feed: { enabled: true, reminders: [
    { ...card('mood', day), entry_id: 'entry', published_at: '' },
    { ...card('yesterday', { ...day, local_date: '2026-12-25' }), entry_id: 'entry', published_at: '' },
  ] },
};

test('a reference carries identities and the exact day, never the words of a reminder', () => {
  const references = ['session', 'once', 'todo', 'activity', 'practice', 'mood']
    .map(id => JSON.parse(JSON.stringify(reminderReference(findReminder(latest, id, now)))));
  assert.deepEqual(references, [
    { kind: 'session', reminder_id: 'session' },
    { kind: 'todo', reminder_id: 'once', action_id: 'once-action' },
    { kind: 'todo', reminder_id: 'todo', action_id: 'todo-action', ...day },
    { kind: 'activity', reminder_id: 'activity', action_id: 'activity-action', ...day },
    { kind: 'practice', reminder_id: 'practice', action_id: 'practice-action', ...day },
    { kind: 'check_in', reminder_id: 'mood', action_id: 'mood-action', ...day },
  ]);
  assert.doesNotMatch(JSON.stringify(references), /Private|entry|session is/);
});

test('an id that is not in the current reminders opens nothing', () => {
  assert.equal(findReminder(latest, 'unknown', now), undefined);
  assert.equal(findReminder(latest, 'yesterday', now), undefined);
  assert.equal(findReminder({ ...latest, feed: { ...latest.feed, enabled: false } }, 'mood', now), undefined);
  assert.equal(findReminder({ actions: [], feed: { enabled: true, reminders: [] } }, 'session', now), undefined);
});
