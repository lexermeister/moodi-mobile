import assert from 'node:assert/strict';
import test from 'node:test';
import { readSnapshot, timeline } from '../src/features/agent/timeline.ts';

function trace(...items) {
  let turn = 0;
  return {
    run_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', revision: items.length, status: 'running',
    events: items.map((item, index) => ({
      id: index + 1, turn: (item.kind === 'decision' || item.kind === 'replan' ? ++turn : turn), state: 'succeeded', outcome: null, choice: null, previous: null, ...item,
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
  assert.equal(rows[1].decision, 'Replan');
  assert.equal(rows[1].turn, 2);
  assert.equal(rows[1].tool, 'read_review_state');
  assert.equal(rows[1].state, 'running');
});

test('a stale decision before dispatch has no tool details or success tick', () => {
  const [row] = timeline(trace(decision, { kind: 'observation', outcome: 'review_changed' }));
  assert.equal(row.tool, undefined);
  assert.equal(row.state, 'abandoned');
});

test('finish preserves the decision alongside explicit verification', () => {
  const rows = timeline(trace({ kind: 'decision', choice: 'read_review_state' },
    { kind: 'tool_call', choice: 'read_review_state' },
    { kind: 'observation', outcome: 'rejected' }, { kind: 'decision', choice: 'finish' },
    { kind: 'verification', outcome: 'rejected' }));
  assert.equal(rows.length, 3);
  assert.equal(rows[0].result, 'Skipped');
  assert.equal(rows[1].title, 'Finish review');
  assert.equal(rows[1].decision, 'Decide');
  assert.equal(rows[2].label, 'Verify');
  assert.equal(rows[2].title, 'Review saved');
});

test('only a saved disposition replaces a pending review', () => {
  const snap = trace({ kind: 'decision', choice: 'review_setup' },
    { kind: 'verification', outcome: 'actions_pending' });
  snap.status = 'waiting_for_user';
  assert.equal(timeline(snap).at(-1).state, 'waiting');
  snap.events.push({ id: 3, turn: 1, kind: 'verification', outcome: 'rejected' });
  assert.equal(timeline(snap).length, 2);
  assert.equal(timeline(snap).at(-1).result, 'Skipped');
});

test('failed tools and untrusted trace copy cannot get a success tick', () => {
  const snap = trace(decision, { ...call, state: 'failed' }, { kind: 'stop', outcome: 'unavailable' });
  assert.equal(timeline(snap)[0].state, 'failed');
  assert.throws(() => readSnapshot(trace({ ...call, choice: 'secret text' }), null));
});

test('patient input stays separate from tool observations and verification', () => {
  const snap = trace(
    { kind: 'decision', choice: 'open_today' },
    { kind: 'tool_call', choice: 'open_today', tool: 'prepare_check_in' },
    { kind: 'observation', outcome: 'opening_ready' },
    { kind: 'verification', outcome: 'rating_pending' },
    { kind: 'input', outcome: 'rating_received' },
    { kind: 'decision', choice: 'suggest_note' },
    { kind: 'tool_call', choice: 'suggest_note', tool: 'finish_reflection' },
    { kind: 'observation', outcome: 'note_proposed' },
    { kind: 'verification', outcome: 'note_pending' },
  );
  snap.goal = 'record_mood';
  snap.status = 'waiting_for_user';
  const rows = timeline(snap);
  assert.equal(rows[0].result, 'Question ready');
  assert.equal(rows[1].label, 'Input');
  assert.equal(rows[1].title, 'Rating received');
  assert.equal(rows[2].tool, 'finish_reflection');
  assert.equal(rows.at(-1).state, 'waiting');
  assert.equal(rows.length, 4);
  snap.events.push({id: 10, turn: 2, kind: 'verification', outcome: 'note_saved'});
  snap.status = 'completed';
  assert.equal(timeline(snap).at(-1).title, 'Check-in and note saved');
  assert.equal(timeline(snap).length, 4);
});

test('brief shows real tool names, counts and a change of focus without inventing a failed call', () => {
  const snap = trace(
    {kind:'decision', choice:'find_topics'},
    {kind:'tool_call', choice:'find_topics'},
    {kind:'observation', outcome:'topics_found', count:1},
    {kind:'decision', choice:'assess_patterns'},
    {kind:'tool_call', choice:'assess_patterns'},
    {kind:'observation', outcome:'limited_ratings', count:1},
    {kind:'replan', choice:'brief_topics', previous:'assess_patterns'},
    {kind:'tool_call', choice:'brief_topics', tool:'generate_brief'},
    {kind:'observation', outcome:'brief_ready'},
  );
  snap.goal = 'prepare_session';
  const rows = timeline(readSnapshot(snap, null));
  assert.equal(rows[0].result, '1 saved topic');
  assert.equal(rows[1].state, 'succeeded');
  assert.equal(rows[2].decision, 'Replan');
  assert.equal(rows[2].turn, 3);
  assert.equal(rows[2].tool, 'generate_brief');
  assert.equal(rows[2].result, 'Brief ready');
  snap.events[7].tool = 'untrusted';
  assert.throws(() => readSnapshot(snap, null));
});


test('app-triggered calls display a numbered tool execution without a decision', () => {
  const [row] = timeline(trace(
    { kind: 'tool_call', turn: 1, choice: 'summarize_entry', tool: 'finish_reflection' },
    { kind: 'observation', turn: 1, outcome: 'summary_ready' },
  ));
  assert.equal(row.turn, 1);
  assert.equal(row.decision, undefined);
  assert.equal(row.tool, 'finish_reflection');
  assert.equal(row.result, 'Summary ready');
});

test('a look through saved records shows how many it found and never what they say', () => {
  const steps = count => timeline(trace({ kind: 'input', outcome: 'wave_message_received' },
    { kind: 'tool_call', choice: 'read_wave_memory' },
    { kind: 'observation', outcome: count ? 'wave_memory_found' : 'wave_memory_empty', count },
    { kind: 'decision', choice: 'show_wave_memory' }));
  assert.ok(readSnapshot(trace({ kind: 'tool_call', choice: 'read_wave_memory' })));
  assert.deepEqual([0, 1, 3].map(count => steps(count).find(row => row.tool === 'read_wave_memory').result),
    ['Nothing saved fits', '1 saved record', '3 saved records']);
  assert.equal(steps(1).at(-1).title, 'Show saved records');
});
