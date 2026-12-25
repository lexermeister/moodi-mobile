import assert from 'node:assert/strict';
import test from 'node:test';
import { isAttemptPending, isOneTime } from '../src/features/actions/pendingAttempts.ts';

const now = new Date(2026, 11, 25, 19);
const agreed = (frequency, timing = null) => ({ frequency, timing });
const attempt = (relevant_date, outcome = 'completed', status = 'confirmed') => ({
  status, outcome, relevant_date, created_at: `${relevant_date ?? '2026-12-25'}T12:00:00`,
});

test('a one-time activity leaves Today for good once it is completed', () => {
  assert.equal(isAttemptPending(agreed('Once'), [], now), true);
  assert.equal(isAttemptPending(agreed('Once'), [attempt('2026-12-25')], now), false);
  assert.equal(isAttemptPending(agreed('Once'), [attempt('2026-12-20')], now), false);
});

test('a one-time activity that was not completed comes back the next day', () => {
  for (const outcome of ['skipped', 'stopped_early', 'partly_completed']) {
    assert.equal(isAttemptPending(agreed('Once'), [attempt('2026-12-25', outcome)], now), false, outcome);
    assert.equal(isAttemptPending(agreed('Once'), [attempt('2026-12-24', outcome)], now), true, outcome);
  }
});

test('a repeating action leaves Today when confirmed for today and returns tomorrow', () => {
  for (const frequency of ['Every day', 'once daily', 'Once a week', 'Next three work mornings', null]) {
    assert.equal(isAttemptPending(agreed(frequency), [attempt('2026-12-25')], now), false, String(frequency));
    assert.equal(isAttemptPending(agreed(frequency), [attempt('2026-12-24')], now), true, String(frequency));
  }
});

test('a draft and an action agreed several times a day always stay reachable', () => {
  assert.equal(isAttemptPending(agreed('Once'), [attempt('2026-12-25'), attempt('2026-12-25', null, 'draft')], now), true);
  for (const frequency of ['twice a day', '3 times a day', 'three times daily', 'Twice daily']) {
    assert.equal(isAttemptPending(agreed(frequency), [attempt('2026-12-25')], now), true, frequency);
  }
  assert.equal(isAttemptPending(agreed('Every day', 'in the morning and before bed'), [attempt('2026-12-25')], now), true);
  assert.equal(isAttemptPending(agreed('10 minutes every day'), [attempt('2026-12-25')], now), false);
  assert.equal(isAttemptPending(agreed('twice a week'), [attempt('2026-12-25')], now), false);
});

test('older attempts without an activity date use the day they were recorded', () => {
  assert.equal(isAttemptPending(agreed('Every day'), [{ ...attempt(null), created_at: '2026-12-25T09:00:00' }], now), false);
  assert.equal(isAttemptPending(agreed('Every day'), [{ ...attempt(null), created_at: '2026-12-24T09:00:00' }], now), true);
});

test('only wording that clearly means one time is treated as one time', () => {
  for (const text of ['Once', 'once.', 'Just once', 'One time', 'one-time', 'Once this week', 'Once before next session']) assert.equal(isOneTime(text), true, text);
  for (const text of ['Once daily', 'Once a week', 'once every evening', 'At least once', '', null]) assert.equal(isOneTime(text), false, String(text));
});
