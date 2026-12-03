import assert from 'node:assert/strict';
import test from 'node:test';
import { completedActionCount } from '../src/features/me/completedActionCount.ts';

const empty = { entries: [], activityAttempts: [], practiceAttempts: [], incomplete: false };

test('counts confirmed check-ins and fully completed activity and practice attempts', () => {
  const attempts = ['completed', 'partly_completed', 'skipped', 'stopped_early'].map(outcome =>
    ({ status: 'confirmed', outcome }));
  assert.equal(completedActionCount({
    ...empty,
    entries: [{ status: 'confirmed' }, { status: 'draft' }],
    activityAttempts: [...attempts, { status: 'draft', outcome: 'completed' }],
    practiceAttempts: attempts,
  }), 3);
});

test('distinguishes an empty history from a partially loaded history', () => {
  assert.equal(completedActionCount(empty), 0);
  assert.equal(completedActionCount({ ...empty, incomplete: true }), undefined);
});
