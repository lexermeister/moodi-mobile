import assert from 'node:assert/strict';
import test from 'node:test';
import { actionTimeLabel, hasSessionTranscript, isProcessing, journalPreview, recordingHandoffState, sessionCommitmentCounts, sessionDate, sessionProcessingMessage, sortedSessions, summaryFolds } from '../src/features/journey/sessionPresentation.ts';
import { sessionStage } from '../src/features/journey/sessionStage.ts';
const recording = (id, overrides = {}) => ({ id, createdAt: '2026-11-13T15:00:00Z', durationMs: 60000, sizeBytes: 100, fileName: `${id}.m4a`, ...overrides });
test('sorts by session calendar day, breaks ties by capture time, and preserves the library order', () => {
  const records = [recording('older', { sessionDate: '2026-11-01' }), recording('later'), recording('earlier', { createdAt: '2026-11-13T12:00:00Z' })];
  assert.deepEqual(sortedSessions(records).map(r => r.id), ['later', 'earlier', 'older']);
  assert.equal(records[0].id, 'older');
  assert.equal(sessionDate(records[0]).getDate(), 1);
});
test('does not present a stale review as reviewed and gives failure precedence', () => {
  const item = recording('review', { sessionInsights: { draft_id: 'current', source_version: 'v2', result: { status: 'draft' } }, sessionInsightsReview: { draft_id: 'old', source_version: 'v1' } });
  assert.equal(sessionStage(item).label, 'Drafted');
  item.sessionInsightsReview = { draft_id: 'current', source_version: 'v2', status: 'reviewed' };
  assert.equal(sessionStage(item).label, 'Checking review status…');
  assert.equal(sessionStage(item, { reviewStatusUnavailable: true }).label, 'Review status unavailable');
  assert.equal(sessionStage(item, { needsReview: false }).label, 'Reviewed');
  assert.equal(sessionStage(item, { editing: true, needsReview: false }).label, 'In Review');
  assert.equal(sessionStage({ ...item, sessionInsightsReview: { ...item.sessionInsightsReview, status: 'draft', revision: 2 } }).label, 'Drafted');
  assert.equal(sessionStage({ ...item, processingStatus: 'failed' }).label, 'Needs retry');
  assert.equal(sessionStage({ ...item, processingStatus: 'transcribing' }).label, 'Processing');
});
test('labels a demo decision only for its current reviewed summary revision', () => {
  const session = recording('current', {
    demoCase: 'low_mood',
    sessionInsights: { draft_id: 'draft', source_version: 'source' },
    sessionInsightsReview: { status: 'reviewed', draft_id: 'draft', source_version: 'source', revision: 2 },
  });
  const result = { status: 'approved', version: 'snapshot', draft_id: 'draft', summary_revision: 2 };
  assert.deepEqual(sessionStage(session, { review: result }), { label: 'Approved', tone: 'success' });
  for (const [status, label] of [
    ['ready', 'Reviewed'], ['pending', 'Shared for approval'], ['rejected', 'Therapist rejected'],
    ['changed', 'New review needed'], ['expired', 'Review link expired'], ['revoked', 'Review link revoked'],
  ]) assert.equal(sessionStage(session, { review: { ...result, status } }).label, label);
  for (const review of [
    { ...result, summary_revision: 1 }, { ...result, draft_id: 'old' }, { ...result, version: null },
    { ...result, blocker: 'actions' }, null,
  ]) assert.notEqual(sessionStage(session, { review }).tone, 'success');
  assert.notEqual(sessionStage({ ...session, demoCase: undefined }, { review: result }).tone, 'success');
  assert.notEqual(sessionStage({ ...session, sessionInsightsReview: undefined }, { review: result }).tone, 'success');
  assert.equal(sessionStage(session, { needsReview: true }).label, 'In Review');
});
test('counts distinct commitments by their original session and transcript after completion or pause', () => {
  const sessions = [
    recording('latest', { backendRecordingId: 'new', sessionInsights: { source_version: 'v2' } }),
    recording('former', { backendRecordingId: 'old', sessionInsights: { source_version: 'v1' } }),
    recording('legacy', { backendRecordingId: 'legacy' }),
  ];
  const active = { id: 'mood', candidate_id: 'C1', recording_id: 'new', transcript_version: 'v2', state: 'active', type: 'record_mood' };
  const todo = { ...active, id: 'todo', candidate_id: 'C3', type: 'todo', completed_at: '2026-12-25',
    occurrence_completions: [{ local_date: '2026-12-24' }, { local_date: '2026-12-25' }] };
  const actions = [
    active,
    { ...active, id: 'duplicate-mood' },
    { ...active, id: 'breathing', candidate_id: 'C2', type: 'practise_relaxation_breathing', state: 'paused' },
    todo,
    { ...todo, candidate_id: 'C4' },
    { ...active, transcript_version: 'v1' },
    { ...active, recording_id: 'other' },
    { ...active, recording_id: 'legacy' },
    // A linked action remains attributed to the session that activated it.
    { ...active, recording_id: 'old', transcript_version: 'v1' },
  ];
  assert.deepEqual(sessionCommitmentCounts(sessions, actions), new Map([['new', 3], ['old', 1]]));
  assert.deepEqual(sessionCommitmentCounts(sessions, [active]), new Map([['new', 1]]));
  assert.deepEqual(sessionCommitmentCounts(sessions, []), new Map());
  assert.deepEqual(sessionCommitmentCounts(sessions, [todo, { ...todo, id: 'second-todo' }]), new Map([['new', 2]]));
});
test('handles legacy local sessions and insufficient source without implying a complete summary', () => {
  assert.equal(sessionStage(recording('legacy')).label, 'Saved');
  assert.equal(sessionStage(recording('partial', { sessionInsights: { result: { status: 'insufficient_source' } } })).label, 'Limited summary');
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

test('gives each check-in its own date and captured local time', () => {
  const checkIn = (hour, offset) => ({
    kind: 'mood', entry: { values: { entry_time: `2026-12-14T${hour}:15:00Z`, timezone_offset_minutes: offset } },
  });
  const first = checkIn('23', 120);
  const sameDay = checkIn('22', 120);
  const previousDay = checkIn('21', 120);
  const time = new Date(2026, 11, 15, 0, 15).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  assert.ok(actionTimeLabel(sameDay).endsWith(` · ${time}`));
  assert.match(actionTimeLabel(first), /15.* · /);
  assert.match(actionTimeLabel(previousDay), /14.* · /);
  assert.match(actionTimeLabel(sameDay), /15.* · /);
});

test('uses the recorded time and Moodi’s current year for all completed action dates', async () => {
  const { setAppClockOffset } = await import('../src/features/demo/appClock.ts');
  const active = new Date(2031, 0, 2, 12);
  setAppClockOffset(active.getTime() - Date.now());
  try {
    for (const kind of ['practice', 'activity', 'todo']) {
      const occurredAt = new Date(2031, 0, 1, 8, 7).toISOString();
      assert.match(actionTimeLabel({ kind, occurredAt, occurrenceDate: '2030-12-31' }), /^Jan 1 · 8:07\sAM$/);
      assert.match(actionTimeLabel({ kind, occurredAt: new Date(2030, 11, 31, 8, 7).toISOString() }),
        /^Dec 31, 2030 · 8:07\sAM$/);
    }
  } finally {
    setAppClockOffset(0);
  }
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
  // Words Moodi suggested are not the person’s own note, so the summary keeps its place.
  entry.ai_reflection.reply.text = 'Bring up the walk.';
  entry.ai_summary = { status: 'ready', text: 'A much longer summary that still says more than a suggestion.' };
  assert.match(preview(), /^A much longer summary/);
  entry.ai_summary = { status: 'pending', text: null };
  entry.values.session_note = '  ';
  assert.equal(preview(), null);
  entry.ai_summary = { status: 'ready', text: 'Mood 7/10' };
  assert.equal(preview(), null);
  // Someone’s own words are shown when there is no summary of them.
  entry.values.context = 'Lunch outside.';
  assert.equal(preview(), 'Lunch outside.');
  delete entry.values.context;
  entry.values.reflection_answers = [{ question: 'What helped?', answer: 'I went outside for lunch.' }];
  assert.equal(preview(), 'I went outside for lunch.');
  delete entry.values.reflection_answers;
  // Without words, the other scores say more than nothing.
  Object.assign(entry.values, { energy_value: 3, sleep_quality_value: 0 });
  assert.equal(preview(), 'Energy 3/10 · Sleep quality 0/10');
});

test('keeps one brief excerpt without changing the original', () => {
  const original = '  It was easier\n to start today. I sat in the garden and watched the birds at breakfast.';
  const item = { kind: 'mood', entry: { values: { session_note: original } } };
  const text = journalPreview(item, 'Mood check-in');
  assert.match(text, /^It was easier to start today\. .*…$/);
  assert.ok(text.length <= 45);
  assert.equal(item.entry.values.session_note, original);
});

test('uses what the person recorded and never repeats the instructions', () => {
  const activity = { kind: 'activity', attempt: { how_it_went: '  Walked slowly.  ', feelings_after: 'Calmer' } };
  assert.equal(journalPreview(activity, 'Walk'), 'Walked slowly.');
  activity.attempt.how_it_went = 'Walk';
  assert.equal(journalPreview(activity, 'Walk'), 'Calmer');
  assert.equal(journalPreview({ kind: 'practice', attempt: { notes: 'My shoulders relaxed.' } }, 'Breathing practice'), 'My shoulders relaxed.');
  assert.equal(journalPreview({ kind: 'practice', attempt: { notes: ' ' } }, 'Breathing practice'), null);
  const action = { title: 'Read', settings: { exact_task: 'One chapter on the train.' }, source_excerpt: 'Unrelated text' };
  assert.equal(journalPreview({ kind: 'todo', action }, 'Read'), null);
  const reports = [{ note: 'Older words' }, { note: 'I read two pages.' }];
  assert.equal(journalPreview({ kind: 'todo', action, reports }, 'Read'), 'I read two pages.');
  assert.equal(journalPreview({ kind: 'note', note: { text: 'We argued.\nThen we talked.' } }, 'Note'), 'We argued. Then we talked.');
});
test('opens every section of a short summary and folds only a long one', () => {
  const summary = (sections, bullets, length) =>
    Array.from({ length: sections }, () => ({ bullets: Array.from({ length: bullets }, () => 'x'.repeat(length)) }));
  // A new summary: five sections of short bullets.
  assert.equal(summaryFolds(summary(5, 3, 75)), false);
  // A summary saved before the short layout: six sections and about 385 words.
  assert.equal(summaryFolds(summary(6, 2, 190)), true);
  // Two sections were always shown in full, however long.
  assert.equal(summaryFolds(summary(2, 6, 300)), false);
  assert.equal(summaryFolds([]), false);
});
