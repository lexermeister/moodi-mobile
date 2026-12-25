import assert from 'node:assert/strict';
import test from 'node:test';
import { actionTimeLabel, activeSessionActionCounts, hasSessionTranscript, isProcessing, journalPreview, recordingHandoffState, sessionDate, sessionProcessingMessage, sessionStatus, sortedSessions, therapistReviewLabel } from '../src/features/journey/sessionPresentation.ts';
const recording = (id, overrides = {}) => ({ id, createdAt: '2026-11-13T15:00:00Z', durationMs: 60000, sizeBytes: 100, fileName: `${id}.m4a`, ...overrides });
test('sorts by session calendar day, breaks ties by capture time, and preserves the library order', () => {
  const records = [recording('older', { sessionDate: '2026-11-01' }), recording('later'), recording('earlier', { createdAt: '2026-11-13T12:00:00Z' })];
  assert.deepEqual(sortedSessions(records).map(r => r.id), ['later', 'earlier', 'older']);
  assert.equal(records[0].id, 'older');
  assert.equal(sessionDate(records[0]).getDate(), 1);
});
test('does not present a stale review as reviewed and gives failure precedence', () => {
  const item = recording('review', { sessionInsights: { draft_id: 'current', source_version: 'v2', result: { status: 'draft' } }, sessionInsightsReview: { draft_id: 'old', source_version: 'v1' } });
  assert.equal(sessionStatus(item), 'Summary draft');
  item.sessionInsightsReview = { draft_id: 'current', source_version: 'v2', status: 'reviewed' };
  assert.equal(sessionStatus(item), 'Summary reviewed');
  assert.equal(sessionStatus({ ...item, sessionInsightsReview: { ...item.sessionInsightsReview, status: 'draft', revision: 2 } }), 'Summary draft');
  assert.equal(sessionStatus({ ...item, processingStatus: 'failed' }), 'Needs retry');
  assert.equal(sessionStatus({ ...item, processingStatus: 'transcribing' }), 'Processing');
});
test('labels a demo decision only for its current reviewed summary revision', () => {
  const session = recording('current', {
    demoCase: 'low_mood',
    sessionInsights: { draft_id: 'draft', source_version: 'source' },
    sessionInsightsReview: { status: 'reviewed', draft_id: 'draft', source_version: 'source', revision: 2 },
  });
  const result = { status: 'approved', version: 'snapshot', draft_id: 'draft', summary_revision: 2 };
  assert.equal(therapistReviewLabel(session, result), 'Demo therapist approved');
  assert.equal(therapistReviewLabel(session, { ...result, status: 'changed' }), 'New review needed');
  assert.equal(therapistReviewLabel(session, { ...result, summary_revision: 1 }), undefined);
  assert.equal(therapistReviewLabel(session, { ...result, draft_id: 'old' }), undefined);
  assert.equal(therapistReviewLabel(session, { ...result, version: null }), undefined);
  assert.equal(therapistReviewLabel(session, null), undefined);
  assert.equal(therapistReviewLabel({ ...session, demoCase: undefined }, result), undefined);
  assert.equal(therapistReviewLabel({ ...session, sessionInsightsReview: undefined }, result), undefined);
});
test('counts active actions by their original session and transcript from the existing action list', () => {
  const sessions = [
    recording('latest', { backendRecordingId: 'new', sessionInsights: { source_version: 'v2' } }),
    recording('former', { backendRecordingId: 'old', sessionInsights: { source_version: 'v1' } }),
    recording('legacy', { backendRecordingId: 'legacy' }),
  ];
  const active = { recording_id: 'new', transcript_version: 'v2', state: 'active', type: 'todo', completed_at: null };
  const actions = [
    active,
    { ...active, type: 'record_mood' },
    { ...active, completed_at: '2026-12-25' },
    { ...active, state: 'paused' },
    { ...active, state: 'superseded' },
    { ...active, transcript_version: 'v1' },
    { ...active, recording_id: 'other' },
    { ...active, recording_id: 'legacy' },
    // A linked action remains attributed to the session that activated it.
    { ...active, recording_id: 'old', transcript_version: 'v1' },
  ];
  assert.deepEqual(activeSessionActionCounts(sessions, actions), new Map([['new', 2], ['old', 1]]));
});
test('handles legacy local sessions and insufficient source without implying a complete summary', () => {
  assert.equal(sessionStatus(recording('legacy')), 'Saved');
  assert.equal(sessionStatus(recording('partial', { sessionInsights: { result: { status: 'insufficient_source' } } })), 'Limited summary');
});
test('describes each automatic processing stage and treats the transcript handoff as busy', () => {
  assert.equal(sessionProcessingMessage(recording('saved')), 'Preparing to upload your recording…');
  assert.equal(sessionProcessingMessage(recording('upload', { processingStatus: 'uploading' })), 'Uploading your recording…');
  assert.equal(sessionProcessingMessage(recording('transcript', { processingStatus: 'transcribing' })), 'Preparing the transcript…');
  assert.equal(sessionProcessingMessage(recording('summary', { processingStatus: 'generating_insights' })), 'Generating the session summary…');
  assert.equal(isProcessing(recording('handoff', { processingStatus: 'ready_for_insights' })), true);
  assert.equal(sessionProcessingMessage(recording('failure', { processingStatus: 'failed', processingError: 'Network unavailable' })), 'Network unavailable');
  assert.equal(sessionProcessingMessage(recording('ready', { processingStatus: 'completed' })), null);
});

test('only a completed recording with summary text gets the review handoff', () => {
  const insights = { result: { status: 'draft', sections: [{ bullets: [{ text: 'A summary point' }] }] } };
  const item = recording('handoff', { processingStatus: 'completed', sessionInsights: insights });
  assert.equal(recordingHandoffState(item), 'ready');
  assert.equal(recordingHandoffState({ ...item, processingStatus: 'generating_insights' }), 'processing');
  assert.equal(recordingHandoffState({ ...item, processingStatus: 'failed' }), 'failed');
  assert.equal(recordingHandoffState({ ...item, sessionInsights: { result: { status: 'insufficient_source', sections: [] } } }), 'limited');
  assert.equal(recordingHandoffState({ ...item, sessionInsights: { result: { status: 'draft', sections: [] } } }), 'limited');
  assert.equal(hasSessionTranscript({ ...item, transcript: '   ' }), false);
  assert.equal(hasSessionTranscript({ ...item, transcriptTurns: [{ role: 'client', text: 'Synthetic transcript' }] }), true);
});

test('shows the day once per run of actions, using the local time captured with a check-in', () => {
  const checkIn = (hour, offset) => ({
    kind: 'mood', entry: { values: { entry_time: `2026-12-14T${hour}:15:00Z`, timezone_offset_minutes: offset } },
  });
  const first = checkIn('23', 120);
  const sameDay = checkIn('22', 120);
  const previousDay = checkIn('21', 120);
  const time = new Date(2026, 11, 15, 0, 15).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  assert.equal(actionTimeLabel(sameDay, first), time);
  assert.match(actionTimeLabel(first), /15.* · /);
  assert.match(actionTimeLabel(previousDay, sameDay), /14.* · /);
  assert.match(actionTimeLabel(sameDay), /15.* · /);
});

test('uses a concise saved summary before the note and never previews drafts or suggestions', () => {
  const entry = {
    values: { mood_value: 7, session_note: 'Bring up the walk.', session_note_draft: 'Unfinished' },
    ai_summary: { status: 'ready', text: 'A walk helped.' },
    ai_reflection: { reply: { kind: 'note', text: 'Suggestion' } },
  };
  const preview = () => journalPreview({ kind: 'mood', entry }, 'Mood check-in');
  assert.equal(preview(), 'A walk helped.');
  entry.ai_summary.text = 'A much longer summary that would push the patient’s own note off the screen.';
  assert.equal(preview(), 'Bring up the walk.');
  entry.ai_summary = { status: 'pending', text: null };
  assert.equal(preview(), 'Bring up the walk.');
  entry.values.session_note = '  ';
  assert.equal(preview(), null);
  entry.ai_summary = { status: 'ready', text: 'Mood 7/10' };
  assert.equal(preview(), null);
});

test('keeps one brief excerpt without changing the original', () => {
  const original = '  It was easier\n to start today. I sat in the garden and watched the birds at breakfast.';
  const item = { kind: 'mood', entry: { values: { session_note: original } } };
  const text = journalPreview(item, 'Mood check-in');
  assert.match(text, /^It was easier to start today\. .*…$/);
  assert.ok(text.length <= 45);
  assert.equal(item.entry.values.session_note, original);
});

test('uses actual reflections and distinct task descriptions, avoiding duplicate titles', () => {
  const activity = { kind: 'activity', attempt: { how_it_went: '  Walked slowly.  ', feelings_after: 'Calmer' } };
  assert.equal(journalPreview(activity, 'Walk'), 'Walked slowly.');
  activity.attempt.how_it_went = 'Walk';
  assert.equal(journalPreview(activity, 'Walk'), 'Calmer');
  assert.equal(journalPreview({ kind: 'practice', attempt: { notes: 'My shoulders relaxed.' } }, 'Breathing practice'), 'My shoulders relaxed.');
  assert.equal(journalPreview({ kind: 'practice', attempt: { notes: ' ' } }, 'Breathing practice'), null);
  const action = { title: 'Read', settings: { exact_task: ' Read. ' }, source_excerpt: 'Unrelated text' };
  assert.equal(journalPreview({ kind: 'todo', action }, 'Read'), null);
  action.settings.exact_task = 'One chapter on the train.';
  assert.equal(journalPreview({ kind: 'todo', action }, 'Read'), 'One chapter on the train.');
});
