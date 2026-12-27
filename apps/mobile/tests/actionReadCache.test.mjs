import assert from 'node:assert/strict';
import test from 'node:test';
import { actionReads, actionsWritten, createActionReadCache, getActionPlanVersion, subscribeToActionPlan } from '../src/features/actions/actionReadCache.ts';

test('shares pending requests and reuses successful empty results until they expire', async () => {
  let now = 0;
  let finish;
  const load = () => new Promise(resolve => { finish = resolve; });
  const cache = createActionReadCache(30_000, () => now);
  const first = cache.read('/actions', load);

  now = 40_000;
  assert.equal(cache.read('/actions', load), first);
  finish([]);
  assert.deepEqual(await first, []);

  now = 69_999;
  assert.equal(cache.read('/actions', load), first);
  now = 70_000;
  assert.deepEqual(await cache.read('/actions', async () => ['new action']), ['new action']);
});

test('evicts rejected reads so a retry can recover', async () => {
  const cache = createActionReadCache(30_000);
  await assert.rejects(cache.read('/actions', async () => { throw new Error('offline'); }), /offline/);
  assert.deepEqual(await cache.read('/actions', async () => []), []);
});

test('invalidated responses cannot replace the cache after a write or reset', async () => {
  let finish;
  const cache = createActionReadCache(30_000);
  const pending = cache.read('/actions', () => new Promise(resolve => { finish = resolve; }));

  cache.clear();
  const fresh = cache.read('/actions', async () => ['saved action']);
  finish(['old action']);
  await pending;

  assert.equal(cache.read('/actions', async () => []), fresh);
  assert.deepEqual(await fresh, ['saved action']);
});

test('an explicit fresh read replaces the previous value reused by navigation', async () => {
  const cache = createActionReadCache(30_000);
  await cache.read('/actions/1/entries', async () => ['draft']);

  const fresh = cache.read('/actions/1/entries', async () => ['confirmed'], false);
  assert.equal(cache.read('/actions/1/entries', async () => []), fresh);
  assert.deepEqual(await fresh, ['confirmed']);
});

test('a saved plan change tells the screen in view to read again, and a check-in draft does not', async () => {
  let heard = 0;
  const stop = subscribeToActionPlan(() => { heard += 1; });
  const version = getActionPlanVersion();
  await actionReads.read('/actions', async () => ['before']);

  // Home was read while the last action was still being saved. The save has to reach it.
  actionsWritten('/recordings/r1/action-candidates/C3/review');
  assert.equal(heard, 1);
  assert.deepEqual(await actionReads.read('/actions', async () => ['before', 'email']), ['before', 'email']);
  actionsWritten('/recordings/r1/actions/confirmation?include_todos=true');
  actionsWritten('/actions/a1/schedule');
  assert.equal(heard, 3);

  actionsWritten('/actions/a1/entries/e1/draft');
  assert.equal(getActionPlanVersion(), version + 3);
  assert.deepEqual(await actionReads.read('/actions', async () => ['fresh']), ['fresh'], 'Every write still clears earlier reads');
  stop();
});
