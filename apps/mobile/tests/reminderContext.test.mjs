import assert from 'node:assert/strict';
import test from 'node:test';
import { isRecurringReminderCard, isTodoReminderCard, readSessionReminder } from '../src/features/reminders/reminderTypes.ts';
import { spokenReminder } from '../src/features/reminders/inAppReminderDomain.ts';

const expires_at = '2026-12-11T00:00:00Z';
const walk = { id: 'occurrence', action_id: 'walk', text: '10-minute walk', title: null, expires_at };
const why = 'You chose a 10-minute walk to make space for yourself. Ready to take that step?';

test('action cards accept a reason and still work with a backend that sends none', () => {
  for (const context of [why, null, undefined]) assert.ok(isTodoReminderCard({ ...walk, context }));
  assert.ok(isTodoReminderCard(walk));
  assert.ok(!isTodoReminderCard({ ...walk, context: { text: why } }));
  const day = { local_date: '2026-12-10', time_zone: 'UTC' };
  assert.ok(isRecurringReminderCard({ ...walk, ...day, context: why }));
});

test('session cards keep the day and the reason, and ignore anything else', () => {
  const card = { kind: 'session', id: 'session', expires_at };
  const text = 'Your next session is tomorrow.';
  const context = 'Take a moment to review what you want to bring.';
  assert.deepEqual(readSessionReminder({ ...card, text, context, published_at: expires_at }), { ...card, text, context });
  assert.deepEqual(readSessionReminder(card), card);
  assert.deepEqual(readSessionReminder({ ...card, text: 7, context: null }), card);
  for (const invalid of [undefined, null, { ...card, kind: 'todo' }, { ...card, id: 7 }, { ...card, expires_at: null }]) {
    assert.equal(readSessionReminder(invalid), undefined);
  }
});

test('screen readers hear the reminder as separate sentences', () => {
  assert.equal(spokenReminder('Activity reminder', '10-minute walk', why), `Activity reminder. 10-minute walk. ${why}`);
  assert.equal(spokenReminder('Session reminder', 'Your next session is tomorrow.', undefined),
    'Session reminder. Your next session is tomorrow.');
});
