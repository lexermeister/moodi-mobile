import assert from 'node:assert/strict';
import test from 'node:test';
import { currentReminders, dismissalKey, nextReminder, readDismissals } from '../src/features/reminders/inAppReminderDomain.ts';

const now = new Date('2026-12-23T23:30:00Z');
const ready = { id: 'occurrence-one', local_date: '2026-12-24', time_zone: 'Europe/Belgrade' };
const expired = { ...ready, id: 'occurrence-old', local_date: '2026-12-23' };

test('selects only current enabled reminders and skips a dismissed occurrence', async () => {
  const reminders = currentReminders({ enabled: true, reminders: [expired, ready] }, now);
  assert.deepEqual(reminders, [ready]);
  assert.deepEqual(currentReminders({ enabled: false, reminders }, now), []);
  const key = await dismissalKey('guest:one', ready.id);
  const keys = { [ready.id]: key };
  assert.equal(nextReminder(reminders, keys, {}, +now), ready);
  assert.equal(nextReminder(reminders, keys, { [key]: +now + 1000 }, +now), undefined);
  assert.equal(nextReminder(reminders, keys, { [key]: +now - 1 }, +now), ready);
});

test('dismissal storage contains only unexpired hashed occurrence identities', async () => {
  const guest = await dismissalKey('guest:one', ready.id);
  const other = await dismissalKey('guest:two', ready.id);
  const privateKey = await dismissalKey('private:one', ready.id);
  assert.match(guest, /^[a-f0-9]{64}$/);
  assert.notEqual(guest, other);
  assert.notEqual(guest, privateKey);
  assert.equal(guest, await dismissalKey('guest:one', ready.id));
  const raw = JSON.stringify({ [guest]: +now + 1000, [other]: +now - 1, [ready.id]: +now + 1000 });
  assert.deepEqual(readDismissals(raw, +now), { [guest]: +now + 1000 });
  assert.deepEqual(readDismissals('invalid', +now), {});
});
