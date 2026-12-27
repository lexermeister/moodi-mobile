import assert from 'node:assert/strict';
import test from 'node:test';
import { isBreathing, practiceDraftLabel, practiceSettings, practiceTitle, parsePracticeMinutes, timerSeconds, practiceSummary, practiceDateLabel, practiceTimeLabel, practiceLogTime } from '../src/features/actions/practiceFlowDomain.ts';
import { breathingRounds, breathResult, ROUND_MS } from '../src/features/actions/boxBreathing.ts';
import { reviewableActionCandidates } from '../src/features/journey/sessionReviewDomain.ts';
import { completedActionTimeline } from '../src/features/journey/completedActionTimeline.ts';

const candidate = { type: 'practise_relaxation_breathing', exact_task: 'Repeat the breathing exercise',
  technique: null, resource_url: null, duration_minutes: null, repetitions: null, limits: null,
  frequency: null, timing: null };

test('practice defaults to daily without a time or invented duration', () => {
  const settings = practiceSettings(candidate);
  assert.equal(settings.frequency, 'Every day');
  assert.equal(settings.reminder_time, null);
  assert.equal(settings.duration_minutes, null);
  assert.equal(practiceSettings({ ...candidate, frequency: 'Once a week', timing: 'after work' }).frequency, 'Once a week');
  assert.equal(practiceTitle(settings), 'Practice breathing');
  assert.equal(practiceTitle({ ...settings, exact_task: 'Repeat muscle relaxation' }), 'Practice relaxation');
});

test('practice minutes are optional and support short attempts', () => {
  assert.equal(parsePracticeMinutes(''), null);
  assert.equal(parsePracticeMinutes('0.5'), 0.5);
  assert.equal(parsePracticeMinutes('0'), 0);
  assert.equal(parsePracticeMinutes('-1'), undefined);
  assert.equal(parsePracticeMinutes('three'), undefined);
});

test('elapsed timer preserves paused time and handles background gaps', () => {
  assert.equal(timerSeconds(35, null, 100000), 35);
  assert.equal(timerSeconds(35, 10000, 45000), 70);
});

// A practice as it is stored. Each test changes only what it is about.
const saved = { relevant_date: '2026-11-25', outcome: 'completed', actual_minutes: null, tension_before: null, tension_after: null,
  before_rating_retrospective: true, notes: null, timer_used: false, timer_elapsed_seconds: 0 };
const timed = (seconds, values = {}) => ({ ...saved, timer_used: true, timer_elapsed_seconds: seconds, ...values });
const said = values => { const { result, timer } = practiceSummary(values); return timer ? `${result} | ${timer}` : result; };

test('practice review preserves optional values and a real zero rating', () => {
  const summary = practiceSummary({ ...saved, tension_before: 0 });
  assert.deepEqual(summary.tension.map(({ label, value, spoken }) => [label, value, spoken]),
    [['Before', 0, 'Tension before, 0 out of 10, recalled afterward'], ['After', null, 'Tension after, not rated']]);
  assert.equal(summary.date, practiceDateLabel('2026-11-25'));
  assert.equal(practiceSummary({ ...saved, notes: ' \n ' }).notes, null, 'Blank words are no note');
  assert.equal(practiceSummary({ ...saved, notes: ' Calmer. ' }).notes, 'Calmer.');
});

test('a timed practice says its measured length once', () => {
  assert.equal(said(timed(25, { outcome: 'stopped_early', actual_minutes: 0.5 })), 'Stopped early · 25 sec');
  assert.equal(said(timed(125, { actual_minutes: 2 })), 'Completed · 2 min 05 sec');
  assert.equal(said(timed(120, { actual_minutes: 2 })), 'Completed · 2 min');
  assert.equal(said(timed(35, { outcome: 'partly_completed' })), 'Partly completed · 35 sec', 'A plain timer suggests no minutes');
});

test('the minutes the guide suggests never count as a correction', () => {
  for (const minutes of [1, 2, 5, 20]) {
    const rounds = breathingRounds(minutes);
    for (let seconds = 1; seconds <= rounds * ROUND_MS / 1000; seconds++) {
      const { outcome, minutes: suggested } = breathResult(seconds * 1000, rounds, minutes);
      assert.equal(practiceSummary(timed(seconds, { outcome, actual_minutes: suggested })).timer, null, `${seconds}s of ${minutes} min`);
    }
  }
});

test('a practice without the timer says the minutes that were reported', () => {
  assert.equal(said({ ...saved, actual_minutes: 5 }), 'Completed · 5 min');
  assert.equal(said({ ...saved, outcome: 'stopped_early', actual_minutes: 0.5 }), 'Stopped early · 0.5 min');
  assert.equal(said({ ...saved, actual_minutes: 0 }), 'Completed · 0 min', 'Zero was typed, so it is shown');
  assert.equal(said(saved), 'Completed', 'An unknown length is left out');
  assert.equal(said({ ...saved, outcome: null }), 'Not reported');
  assert.equal(said(timed(0, { actual_minutes: 3 })), 'Completed · 3 min', 'A timer that never ran measured nothing');
});

test('minutes that were really changed stay, with the timer beside them', () => {
  assert.equal(said(timed(25, { outcome: 'partly_completed', actual_minutes: 5 })), 'Partly completed · 5 min | Timer: 25 sec');
  assert.equal(said(timed(600, { actual_minutes: 4 })), 'Completed · 4 min | Timer: 10 min');
  assert.equal(said(timed(150, { actual_minutes: 2 })), 'Completed · 2 min 30 sec', 'Half a minute is still rounding');
  assert.equal(said(timed(151, { actual_minutes: 2 })), 'Completed · 2 min | Timer: 2 min 31 sec');
});

test('a skipped practice is not given a length, and its timer is not hidden', () => {
  assert.equal(said({ ...saved, outcome: 'skipped' }), 'Skipped');
  assert.equal(said(timed(25, { outcome: 'skipped' })), 'Skipped | Timer: 25 sec');
  assert.equal(said(timed(25, { outcome: 'skipped', actual_minutes: 0.5 })), 'Skipped | Timer: 25 sec');
});

test('only a before rating given afterward is marked as recalled', () => {
  const captions = values => practiceSummary({ ...saved, tension_before: 7, tension_after: 4, ...values }).tension.map(item => item.caption);
  assert.deepEqual(captions({}), ['Recalled', null]);
  assert.deepEqual(captions({ before_rating_retrospective: false }), [null, null]);
  assert.deepEqual(captions({ tension_before: null }), [null, null], 'Nothing was recalled');
  assert.deepEqual(practiceSummary({ ...saved, tension_before: 7, tension_after: 4, before_rating_retrospective: false }).tension.map(item => item.spoken),
    ['Tension before, 7 out of 10', 'Tension after, 4 out of 10']);
});

test('practice dates keep the recorded calendar day across time zones', () => {
  const previous = process.env.TZ;
  try {
    for (const timezone of ['America/Los_Angeles', 'Pacific/Auckland', 'Europe/Belgrade']) {
      process.env.TZ = timezone;
      assert.equal(practiceDateLabel('2026-11-26'), new Date(2026, 10, 26, 12).toLocaleDateString(undefined,
        { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }));
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('practice time labels use the local logging time at each boundary', () => {
  for (const [hour, expected] of [[0, 'Before Sleep'], [4, 'Before Sleep'], [5, 'Morning'],
    [11, 'Morning'], [12, 'Midday'], [16, 'Midday'], [17, 'Evening'], [20, 'Evening'],
    [21, 'Before Sleep'], [23, 'Before Sleep']]) {
    assert.equal(practiceTimeLabel(new Date(2026, 10, 26, hour, 0).toISOString()), expected);
  }
  assert.equal(practiceTimeLabel('invalid'), null);
});

test('review keeps the original logging period after an amendment', () => {
  const original = '2026-11-26T09:00:00Z';
  assert.equal(practiceLogTime({ updated_at: '2026-11-27T22:00:00Z', history: [
    { status: 'draft', saved_at: '2026-11-26T08:55:00Z' },
    { status: 'confirmed', saved_at: original },
  ] }), original);
  assert.equal(practiceLogTime({ updated_at: original, history: [] }), original);
});

test('practice coexists with other actions in review and confirmed Journey history', () => {
  const insights = { result: { action_candidates: [
    { id: 'C1', type: 'record_mood' }, { id: 'C2', ...candidate },
    { id: 'C3', type: 'do_enjoyable_or_meaningful_activity' },
  ] } };
  assert.equal(reviewableActionCandidates(insights).length, 3);
  const attempts = [{ id: 'p1', status: 'confirmed', outcome: 'partly_completed', updated_at: '2026-11-25T12:00:00Z', history: [] },
    { id: 'p2', status: 'draft', outcome: null, updated_at: '2026-11-25T12:00:00Z', history: [] }];
  assert.deepEqual(completedActionTimeline([], [], [], attempts)[0].map(row => row.id), ['practice:p1']);
});

test('practice amendments stay in the original Journey period', () => {
  const attempt = { id: 'p1', status: 'confirmed', outcome: 'completed', updated_at: '2026-11-27T12:00:00Z',
    history: [{ status: 'draft', saved_at: '2026-11-23T12:00:00Z' },
      { status: 'confirmed', saved_at: '2026-11-24T12:00:00Z' }] };
  const groups = completedActionTimeline([{ createdAt: '2026-11-25T12:00:00Z' }], [], [], [attempt]);
  assert.deepEqual(groups.map(group => group.map(row => row.id)), [[], ['practice:p1']]);
});

test('queued practice drafts and confirmation serialize revisions and recover lost responses', async () => {
  const { newPracticeData, PracticeAttemptWriter } = await import('../src/features/actions/practiceFlowDomain.ts');
  let saved;
  let loseResponse = true;
  const revisions = [];
  const writer = new PracticeAttemptWriter({
    save: async (data, revision) => {
      revisions.push(revision);
      saved = { ...data, revision: revision + 1 };
      if (loseResponse) { loseResponse = false; throw new Error('Lost response'); }
      return saved;
    }, load: async () => saved,
  });
  const draft = newPracticeData();
  const [, confirmed] = await Promise.all([writer.write(draft), writer.write({ ...draft, status: 'confirmed', outcome: 'completed' })]);
  assert.deepEqual(revisions, [0, 1]);
  assert.equal(confirmed.status, 'confirmed');
  assert.equal(confirmed.revision, 2);
});

test('practice retries never overwrite a conflicting saved outcome', async () => {
  const { newPracticeData, PracticeAttemptWriter } = await import('../src/features/actions/practiceFlowDomain.ts');
  const values = newPracticeData();
  const writer = new PracticeAttemptWriter({ save: async () => { throw new Error('Conflict'); },
    load: async () => ({ ...values, notes: 'Changed elsewhere', revision: 2 }) });
  await assert.rejects(writer.write(values), /Conflict/);
  await assert.rejects(writer.write({ ...values, notes: 'My correction' }), /changed/);
});

test('an open breathing draft asks for the check-in, and relaxation still resumes', () => {
  const breathing = { exact_task: 'Two minutes of comfortable breathing', technique: null };
  const relaxation = { exact_task: 'Repeat muscle relaxation', technique: null };
  assert.equal(isBreathing(breathing), true);
  assert.equal(isBreathing(relaxation), false);
  assert.equal(practiceDraftLabel(breathing), 'Finish check-in');
  assert.equal(practiceDraftLabel(relaxation), 'Resume practice');
});
