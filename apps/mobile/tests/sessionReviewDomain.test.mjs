import assert from 'node:assert/strict';
import test from 'node:test';
import { actionReviewComplete, activityCandidates, isActionResolved, pendingActions, recordMoodCandidates, reviewableActionCandidates, reviewRemaining, summaryReviewRequest } from '../src/features/journey/sessionReviewDomain.ts';

const insights = {
  draft_id: 'draft-1', source_version: 'source-1', result: { status: 'draft',
    action_candidates: [{ id: 'mood', type: 'record_mood' }, { id: 'other', type: 'record_rating' }],
    sections: [{ bullets: [{ item_id: 'a', text: 'First point' }, { item_id: 'b', text: 'Second point' }] }],
  },
};

test('the action review step shows only Record mood and keeps summary review separate', () => {
  assert.deepEqual(recordMoodCandidates(insights).map(candidate => candidate.id), ['mood']);
  assert.deepEqual(summaryReviewRequest(insights), {
    draft_id: 'draft-1', source_version: 'source-1',
    items: [
      { item_id: 'a', disposition: 'retained', displayed_text: 'First point' },
      { item_id: 'b', disposition: 'retained', displayed_text: 'Second point' },
    ],
  });
});

test('review includes activity candidates in transcript order', () => {
  const withActivity = { ...insights, result: { ...insights.result, action_candidates: [
    { id: 'activity', type: 'do_enjoyable_or_meaningful_activity' },
    ...insights.result.action_candidates,
  ] } };
  assert.deepEqual(reviewableActionCandidates(withActivity).map(candidate => candidate.id), ['activity', 'mood']);
});

test('review shows an activity only once when an older draft contains several variants', () => {
  const withDuplicates = { ...insights, result: { ...insights.result, action_candidates: [
    { id: 'first', type: 'do_enjoyable_or_meaningful_activity', frequency: 'daily' },
    { id: 'second', type: 'do_enjoyable_or_meaningful_activity', frequency: 'weekly' },
    ...insights.result.action_candidates,
    { id: 'third', type: 'do_enjoyable_or_meaningful_activity', timing: 'evening' },
  ] } };
  assert.deepEqual(activityCandidates(withDuplicates).map(candidate => candidate.id), ['first']);
  assert.deepEqual(reviewableActionCandidates(withDuplicates).map(candidate => candidate.id), ['first', 'mood']);
});

test('a limited or unidentifiable summary cannot be marked reviewed', () => {
  assert.equal(summaryReviewRequest({ ...insights, result: { ...insights.result, status: 'insufficient_source' } }), null);
  assert.equal(summaryReviewRequest({ ...insights, result: { ...insights.result, sections: [{ bullets: [{ text: 'No ID' }] }] } }), null);
  assert.equal(summaryReviewRequest({ ...insights, result: { ...insights.result, sections: [] } }), null);
});

test('only saved action decisions count toward finishing a session review', () => {
  for (const state of ['active', 'linked_existing', 'not_added']) assert.equal(isActionResolved(state), true);
  for (const state of [undefined, 'needs_setup', 'already_active', 'conflict', 'error']) {
    assert.equal(isActionResolved(state), false);
  }
});

test('completion follows the current draft and accepts compatible saved confirmations', () => {
  const confirmation = { draft_id: 'draft-1', source_version: 'source-1', candidate_ids: ['mood'] };
  assert.equal(actionReviewComplete(insights, confirmation), true);
  assert.equal(actionReviewComplete(insights, { ...confirmation, candidate_ids: ['mood', 'other'] }), true);
  assert.equal(actionReviewComplete(insights, { ...confirmation, draft_id: 'old-draft' }), false);
  assert.equal(actionReviewComplete(insights, { ...confirmation, source_version: 'old-source' }), false);
  assert.equal(actionReviewComplete(insights, { ...confirmation, candidate_ids: ['other'] }), false);
});

test('multiple to-dos coexist with specialized actions and count toward confirmation', () => {
  const mixed = { ...insights, result: { ...insights.result, action_candidates: [
    { id: 'meeting', type: 'todo' },
    { id: 'mood', type: 'record_mood' },
    { id: 'notebook', type: 'todo' },
    { id: 'breathing', type: 'practise_relaxation_breathing' },
  ] } };
  const ids = ['meeting', 'mood', 'notebook', 'breathing'];
  assert.deepEqual(reviewableActionCandidates(mixed).map(candidate => candidate.id), ids);
  const confirmation = { draft_id: mixed.draft_id, source_version: mixed.source_version, candidate_ids: ids };
  assert.equal(actionReviewComplete(mixed, confirmation), true);
  assert.equal(actionReviewComplete(mixed, { ...confirmation, candidate_ids: ['mood', 'breathing'] }), false);
});

test('actions already added or skipped are no longer waiting for review', () => {
  const candidates = [{ id: 'walk' }, { id: 'note' }, { id: 'mood' }];
  const left = states => pendingActions(candidates, states).map(candidate => candidate.id);
  assert.deepEqual(left({}), ['walk', 'note', 'mood']);
  assert.deepEqual(left({ walk: { status: 'active' }, note: { status: 'not_added' }, mood: { status: 'needs_setup' } }), ['mood']);
  assert.deepEqual(left({ walk: { status: 'active' }, note: { status: 'not_added' }, mood: { status: 'linked_existing' } }), []);
});

test('Home says only what is left to review', () => {
  assert.equal(reviewRemaining(false, 3), 'Summary and 3 actions to review');
  assert.equal(reviewRemaining(false, 1), 'Summary and 1 action to review');
  assert.equal(reviewRemaining(false, 0), 'Summary to review');
  // Until the decisions load, or if they can't, Home gives no number rather than a wrong one.
  assert.equal(reviewRemaining(false, undefined), 'Summary and actions to review');
  assert.equal(reviewRemaining(true, 2), 'Action review to finish');
});
