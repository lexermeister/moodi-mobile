import assert from 'node:assert/strict';
import test from 'node:test';
import { followsEnd } from '../src/features/shell/waveFollow.ts';

test('moving up to read stops following, and coming back to the end starts it again', () => {
  assert.equal(followsEnd(true, { from: 221, top: 40, left: 181 }), false);
  assert.equal(followsEnd(false, { from: 40, top: 120, left: 101 }), false);
  assert.equal(followsEnd(false, { from: 120, top: 200, left: 21 }), true);
});

test('a message that grows the list below the same place is not someone reading', () => {
  assert.equal(followsEnd(true, { from: 123, top: 123, left: 98 }), true);
  // Shorter content moves the list up by itself, and leaves it at the end.
  assert.equal(followsEnd(true, { from: 221, top: 197, left: 0 }), true);
  // On the way to the end after "Latest".
  assert.equal(followsEnd(true, { from: 40, top: 90, left: 131 }), true);
});

test('a slow move up counts once the end is out of reach', () => {
  let following = true;
  for (let top = 220; top >= 160; top--) following = followsEnd(following, { from: top + 1, top, left: 221 - top });
  assert.equal(following, false);
});
