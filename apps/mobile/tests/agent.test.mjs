import assert from 'node:assert/strict';
import test from 'node:test';
import { readSnapshot, timeline } from '../src/features/agent/timeline.ts';

function trace(...items) {
  return {
    run_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', revision: items.length, status: 'running',
    events: items.map((item, index) => ({
      id: index + 1, turn: 1, state: 'succeeded', outcome: null, choice: null, previous: null, ...item,
    })),
  };
}

const decision = { kind: 'decision', choice: 'read_schedule' };
const call = { kind: 'tool_call', choice: 'read_schedule' };

test('tool result updates one row and earlier snapshots cannot rewind the inspector', () => {
  const running = trace(decision, { ...call, state: 'running' });
  const done = trace(decision, call, { kind: 'observation', outcome: 'scheduled' });
  assert.equal(timeline(running)[0].state, 'running');
  assert.equal(readSnapshot(running, done), done);
  assert.equal(readSnapshot(done, running), done);
  const rows = timeline(done);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].state, 'succeeded');
  assert.equal(rows[0].result, 'Reminder already set');
  assert.equal(rows[0].id, timeline(running)[0].id);
});

test('replans preserve the decision, triggering observation, and new tool', () => {
  const snap = trace(decision, call, { kind: 'observation', outcome: 'review_changed' },
    { kind: 'replan', previous: 'read_schedule', choice: 'read_review_state' },
    { kind: 'tool_call', choice: 'read_review_state', state: 'running' });
  const rows = timeline(snap);
  assert.equal(rows[0].result, 'Review changed');
  assert.equal(rows[0].state, 'abandoned');
  assert.equal(rows[1].previous, rows[0].title);
  assert.equal(rows[1].tool, 'read_review_state');
  assert.equal(rows[1].state, 'running');
});

test('a stale decision before dispatch has no tool details or success tick', () => {
  const [row] = timeline(trace(decision, { kind: 'observation', outcome: 'review_changed' }));
  assert.equal(row.tool, undefined);
  assert.equal(row.state, 'abandoned');
});

test('finish and verification display the saved result only once', () => {
  const rows = timeline(trace({ kind: 'decision', choice: 'read_review_state' },
    { kind: 'tool_call', choice: 'read_review_state' },
    { kind: 'observation', outcome: 'rejected' }, { kind: 'decision', choice: 'finish' },
    { kind: 'verification', outcome: 'rejected' }));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].result, 'Skipped');
  assert.equal(rows[1].title, 'Review saved');
  assert.equal(rows[1].result, undefined);
});

test('only a saved disposition replaces a pending review', () => {
  const snap = trace({ kind: 'decision', choice: 'review_setup' },
    { kind: 'verification', outcome: 'actions_pending' });
  assert.equal(timeline(snap).at(-1).state, 'waiting');
  snap.events.push({ id: 3, kind: 'verification', outcome: 'rejected' });
  assert.equal(timeline(snap).length, 2);
  assert.equal(timeline(snap).at(-1).result, 'Skipped');
});

test('failed tools and untrusted trace copy cannot get a success tick', () => {
  const snap = trace(decision, { ...call, state: 'failed' }, { kind: 'stop', outcome: 'unavailable' });
  assert.equal(timeline(snap)[0].state, 'failed');
  assert.throws(() => readSnapshot(trace({ ...call, choice: 'secret text' }), null));
});
