import assert from 'node:assert/strict';
import test from 'node:test';
import { hasSessionTranscript, isProcessing, recordingHandoffState, sessionDate, sessionProcessingMessage, sessionStatus, sortedSessions } from '../src/features/journey/sessionPresentation.ts';
const recording = (id, overrides = {}) => ({ id, createdAt: '2026-11-13T15:00:00Z', durationMs: 60000, sizeBytes: 100, fileName: `${id}.m4a`, ...overrides });
test('sorts by session calendar day, breaks ties by capture time, and preserves the library order', () => {
  const records = [recording('older', { sessionDate: '2026-11-01' }), recording('later'), recording('earlier', { createdAt: '2026-11-13T12:00:00Z' })];
  assert.deepEqual(sortedSessions(records).map(r => r.id), ['later', 'earlier', 'older']);
  assert.equal(records[0].id, 'older');
  assert.equal(sessionDate(records[0]).getDate(), 1);
});
test('does not present a stale review as reviewed and gives failure precedence', () => {
  const item = recording('review', { sessionInsights: { draft_id: 'current', source_version: 'v2', result: { status: 'draft' } }, sessionInsightsReview: { draft_id: 'old', source_version: 'v1' } });
  assert.equal(sessionStatus(item), 'Ready to review');
  item.sessionInsightsReview = { draft_id: 'current', source_version: 'v2', status: 'reviewed' };
  assert.equal(sessionStatus(item), 'Reviewed');
  assert.equal(sessionStatus({ ...item, sessionInsightsReview: { ...item.sessionInsightsReview, status: 'draft', revision: 2 } }), 'Ready to review');
  assert.equal(sessionStatus({ ...item, processingStatus: 'failed' }), 'Needs retry');
  assert.equal(sessionStatus({ ...item, processingStatus: 'transcribing' }), 'Processing');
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
