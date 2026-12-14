import assert from 'node:assert/strict';
import test from 'node:test';
import { captureReflectionDraft } from '../src/features/actions/moodReflectionDomain.ts';
import { cleanMoodValues, latestMoodDraft, moodRatingsSummary, moodSteps, MoodDraftWriter, skipMoodStep } from '../src/features/actions/moodWizardDomain.ts';

const values = { relevant_date: '2026-11-16', entry_time: '2026-11-16T12:00:00Z', timezone_offset_minutes: 0,
  day_key: '2026-11-16', mood_value: 0, mood_label: null, context: null, scale_id: 'overall-day-mood-0-10-v1', current_step: 'review' };

test('only selected questions appear and intensity depends on a supplied feeling', () => {
  assert.deepEqual(moodSteps(['mood'], values), ['mood', 'feelings', 'context', 'thoughts', 'actions_taken', 'review']);
  assert.deepEqual(moodSteps(['mood', 'energy'], { ...values, custom_feeling: ' hopeful ' }),
    ['mood', 'additional_ratings', 'feelings', 'intensity', 'context', 'thoughts', 'actions_taken', 'review']);
  assert.equal(moodSteps(['mood'], { ...values, custom_feeling: '  ' }).includes('intensity'), false);
});

test('skipping feelings clears dependent intensity, preserves zero mood and other answers', () => {
  const skipped = skipMoodStep({ ...values, energy_value: 0, feelings: ['Calm'], feeling_intensity: 0 }, 'feelings');
  assert.equal(skipped.feeling_intensity, null);
  assert.deepEqual(skipped.feelings, []);
  assert.equal(skipped.energy_value, 0);
  assert.equal(skipped.mood_value, 0);
  assert.equal(cleanMoodValues({ ...values, custom_feeling: ' ', feeling_intensity: 7 }).feeling_intensity, null);
});

test('skipping an unanswered follow-up keeps earlier answers and the recorded ratings', () => {
  const earlierAnswers = [{ question_id: 'first', question: 'How was the day?', answer: 'I went outside.' }];
  const draft = { ...values, energy_value: 6, motivation_value: null, reflection_answers: earlierAnswers, reflection_draft: ' ' };
  const reviewed = captureReflectionDraft(draft, {
    generation_id: 'second', reply: { kind: 'question', text: 'What stood out about the walk?' },
  });
  assert.deepEqual(reviewed.reflection_answers, earlierAnswers);
  assert.equal(reviewed.reflection_draft, null);
  assert.equal(moodRatingsSummary(reviewed), 'Mood 0/10 · Energy 6/10');
});

test('the summary can be made from ratings or a mood label alone', () => {
  assert.equal(moodRatingsSummary(values), 'Mood 0/10');
  assert.equal(moodRatingsSummary({ ...values, mood_value: null, mood_label: 'Hopeful' }), 'Mood Hopeful');
});

test('resume finds latest unfinished entry even when a newer confirmed entry exists', () => {
  const draft = { id: 'draft', status: 'draft', updated_at: '2026-11-15' };
  assert.equal(latestMoodDraft([draft, { id: 'confirmed', status: 'confirmed', updated_at: '2026-11-16' }]).id, 'draft');
});

test('autosaves serialize revisions and confirmation waits for all answers', async () => {
  const calls = [];
  let revision = 0;
  const writer = new MoodDraftWriter({
    save: async (v, expected) => {
      assert.equal(expected, revision || null);
      await new Promise(resolve => setTimeout(resolve, 5));
      calls.push(v.mood_value);
      return { values: v, revision: ++revision, status: 'draft' };
    },
    confirm: async (v, expected) => { assert.equal(expected, 2); calls.push('confirmed'); return { values: v }; },
    load: async () => undefined,
  });
  await Promise.all([writer.save(values), writer.save({ ...values, mood_value: 8 }), writer.confirm({ ...values, mood_value: 8 })]);
  assert.deepEqual(calls, [0, 8, 'confirmed']);
});

test('lost draft response reconciles persisted answer before next save', async () => {
  let stored;
  let calls = 0;
  const writer = new MoodDraftWriter({
    save: async (v, expected) => {
      if (++calls === 1) { stored = { status: 'draft', values: v, revision: 1 }; throw new Error('Network response lost'); }
      assert.equal(expected, 1);
      return { status: 'draft', values: v, revision: 2 };
    }, load: async () => stored, confirm: async () => undefined,
  });
  await writer.save(values);
  await writer.save({ ...values, mood_value: 4 });
});

test('conflicting saved answers are not overwritten during recovery; failed saves can retry', async () => {
  let fail = true;
  const writer = new MoodDraftWriter({
    save: async v => { if (fail) throw new Error('Conflict'); return { values: v, revision: 1 }; },
    load: async () => ({ status: 'draft', values: { ...values, mood_value: 9 }, revision: 5 }),
    confirm: async () => undefined,
  });
  await assert.rejects(writer.save(values), /Conflict/);
  fail = false;
  await writer.save(values);
});

test('a stalled autosave releases the queue and lets the submitted turn save', async () => {
  const sent = { ...values, current_step: 'reflection', reflection_draft: null,
    reflection_answers: [{ question_id: 'question', question: 'What shaped your day?', answer: 'A difficult conversation.' }] };
  const previousDraft = { ...values, current_step: 'reflection', reflection_draft: 'A difficult' };
  const entry = { values, revision: 1, status: 'draft' };
  let stored = entry;
  let stalledSignal;

  const writer = new MoodDraftWriter({
    save: async (draft, revision, signal) => {
      if (draft.reflection_draft) {
        stalledSignal = signal;
        stored = { values: draft, revision: 2, status: 'draft' };
        return new Promise(() => {});
      }
      assert.equal(revision, 2);
      assert.deepEqual(draft.reflection_answers, sent.reflection_answers);
      stored = { values: draft, revision: 3, status: 'draft' };
      return stored;
    },
    load: async () => stored,
    confirm: async () => undefined,
  }, entry, 10);

  const autosave = writer.save(previousDraft);
  const submission = writer.save(sent);
  assert.equal(await autosave, 2);
  assert.equal(await submission, 3);
  assert.equal(stalledSignal.aborted, true);
  assert.deepEqual(stored.values.reflection_answers, sent.reflection_answers);
});

test('a stalled draft recovery also releases the queue', async () => {
  let calls = 0;
  let recoverySignal;
  const writer = new MoodDraftWriter({
    save: async (draft, revision) => {
      assert.equal(revision, 1);
      if (++calls === 1) return new Promise(() => {});
      return { values: draft, revision: 2, status: 'draft' };
    },
    load: signal => {
      recoverySignal = signal;
      return new Promise(() => {});
    },
    confirm: async () => undefined,
  }, { values, revision: 1, status: 'draft' }, 10);

  const first = writer.save({ ...values, energy_value: 4 });
  const second = writer.save({ ...values, energy_value: 8 });
  await assert.rejects(first, /Saving your check-in took too long/);
  assert.equal(await second, 2);
  assert.equal(recoverySignal.aborted, true);
});

test('superseded autosaves waiting in the queue do not delay submission', async () => {
  const writes = [];
  const writer = new MoodDraftWriter({
    save: async (draft, revision) => {
      writes.push(draft.reflection_draft ?? 'submitted');
      return { values: draft, revision: revision + 1, status: 'draft' };
    },
    load: async () => undefined,
    confirm: async () => undefined,
  }, { values, revision: 1, status: 'draft' });
  const autosave = new AbortController();
  const outdated = writer.save({ ...values, reflection_draft: 'old partial reply' }, autosave.signal);
  autosave.abort();
  const turn = writer.save({ ...values, reflection_draft: null,
    reflection_answers: [{ question_id: 'question', question: 'What shaped your day?', answer: 'A difficult conversation.' }] });
  assert.equal(await outdated, 1);
  assert.equal(await turn, 2);
  assert.deepEqual(writes, ['submitted']);
});
