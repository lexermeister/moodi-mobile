import assert from 'node:assert/strict';
import test from 'node:test';
import { formatMoodOpening, isMoodPreparation, localMoodDate, moodRatingQuestion } from '../src/features/actions/moodPreparationDomain.ts';
import { latestMoodDraft } from '../src/features/actions/moodWizardDomain.ts';
import { hasConfirmedMoodForToday } from '../src/features/actions/moodSchedule.ts';

const action = { settings: { preferred_time_zone: 'Europe/Belgrade' } };
const entry = (id, day, updated, status = 'draft') => ({ id, status, updated_at: updated,
  values: { relevant_date: day, day_key: day, entry_time: `${day}T12:00:00Z` } });

test('daily resume excludes yesterday even when yesterday was edited more recently', () => {
  const rows = [entry('older-day', '2026-11-28', '2026-11-30T10:00:00Z'),
    entry('today', '2026-11-29', '2026-11-29T10:00:00Z')];
  assert.equal(latestMoodDraft(rows, action, new Date('2026-11-29T12:00:00Z')).id, 'today');
  assert.equal(latestMoodDraft(rows, action, new Date('2026-11-30T12:00:00Z')), undefined);
});

test('daily boundary uses the action timezone and backfills do not complete today', () => {
  const now = new Date('2026-11-29T23:30:00Z');
  const rows = [entry('today', '2026-11-30', '2026-11-29T23:35:00Z'),
    entry('backfill', '2026-11-29', '2026-11-30T10:00:00Z', 'confirmed')];
  assert.equal(latestMoodDraft(rows, action, now).id, 'today');
  assert.equal(hasConfirmedMoodForToday(action, rows, now), false);
});

test('saved date tokens render yesterday only when it is actually yesterday', () => {
  const saved = 'In your {{date:2026-11-27}} check-in, you mentioned enjoying your walk.';
  assert.match(formatMoodOpening(saved, 'Europe/Belgrade', new Date('2026-11-28T12:00:00Z')), /your yesterday check-in/);
  assert.match(formatMoodOpening(saved, 'Europe/Belgrade', new Date('2026-11-29T12:00:00Z')), /November 27/);
  assert.equal(saved.includes('{{date:2026-11-27}}'), true);
});

test('date labels handle DST, month rollover, and the action timezone', () => {
  assert.equal(formatMoodOpening('{{date:2026-10-25}}', 'Europe/Belgrade', new Date('2026-10-25T23:30:00Z')), 'yesterday');
  assert.equal(formatMoodOpening('{{date:2026-11-30}}', 'Europe/Belgrade', new Date('2026-12-01T10:00:00Z')), 'yesterday');
  assert.equal(localMoodDate('Asia/Tokyo', new Date('2026-11-29T22:00:00Z')), '2026-11-30');
  assert.equal(formatMoodOpening('{{date:2026-11-30}}', 'Asia/Tokyo', new Date('2026-11-29T22:00:00Z')), 'today');
});

test('ready preparations require saved prose, while failure may omit it', () => {
  const preparation = { status: 'ready', generation_id: 'id', started_at: 'now', generated_at: 'now',
    model: 'model', prompt_version: 'v1', opening: { introduction: 'A welcome.', reflection_prompt: null, source_ids: [] }, sources: [] };
  assert.equal(isMoodPreparation(preparation), true);
  assert.equal(isMoodPreparation({ ...preparation, opening: null }), false);
  assert.equal(isMoodPreparation({ ...preparation, status: 'unavailable', opening: null }), true);
  assert.equal(isMoodPreparation({ ...preparation, opening: { ...preparation.opening, introduction: 5 } }), false);
});

test('per-question copy uses saved context and dates, with legacy and failure fallbacks', async () => {
  const { moodQuestionText } = await import('../src/features/actions/moodPreparationDomain.ts');
  const prepared = { status: 'ready', opening: { introduction: 'Welcome.', reflection_prompt: null, source_ids: [],
    questions: [{ target: 'energy', text: 'You mentioned low energy in your check-in from {{date:2026-11-27}}. How was your energy?', source_ids: ['entry:previous'] },
      { target: 'sleep_quality', text: 'How would you rate the quality of your sleep?', source_ids: [] }] } };
  assert.match(moodQuestionText(prepared, 'energy', 'Generic energy question', 'Europe/Belgrade', new Date('2026-11-28T12:00:00Z')), /from yesterday/);
  assert.equal(moodQuestionText(prepared, 'sleep_quality', 'Generic sleep question', 'Europe/Belgrade'), 'How would you rate the quality of your sleep?');
  assert.equal(moodQuestionText(prepared, 'motivation', 'Generic motivation question', 'Europe/Belgrade'), 'Generic motivation question');
  assert.equal(moodQuestionText({ status: 'unavailable' }, 'energy', 'Fallback', 'Europe/Belgrade'), 'Fallback');
  assert.equal(moodQuestionText({ status: 'ready', opening: { introduction: 'Old opening' } }, 'energy', 'Legacy fallback', 'Europe/Belgrade'), 'Legacy fallback');
});

test('question parsing rejects unsupported targets, duplicate questions, and invalid content', () => {
  const prepared = { status: 'ready', generation_id: 'id', started_at: 'now', generated_at: 'now',
    model: 'model', prompt_version: 'v2', sources: [], opening: { introduction: 'Welcome.', reflection_prompt: null, source_ids: [],
      questions: [{ target: 'energy', text: 'How was your energy?', source_ids: [] }] } };
  assert.equal(isMoodPreparation(prepared), true);
  for (const changes of [{ target: 'new_medical_test' }, { text: '' }, { text: 3 }, { source_ids: [3] }]) {
    assert.equal(isMoodPreparation({ ...prepared, opening: { ...prepared.opening, questions: [{ ...prepared.opening.questions[0], ...changes }] } }), false);
  }
  assert.equal(isMoodPreparation({ ...prepared, opening: { ...prepared.opening, questions: [...prepared.opening.questions, ...prepared.opening.questions] } }), false);
});

test('pending question extensions may retain the original saved introduction', () => {
  const pending = { status: 'pending', generation_id: 'id', started_at: 'now', generated_at: 'earlier',
    model: 'model', prompt_version: 'v2', sources: [], opening: { introduction: 'Original opening.', reflection_prompt: null, source_ids: [] } };
  assert.equal(isMoodPreparation(pending), true);
});

test('preparation failures expose only known safe reason codes', () => {
  const failed = { status: 'unavailable', generation_id: 'id', started_at: 'now', generated_at: null,
    model: 'model', prompt_version: 'v2', sources: [], opening: null };
  assert.equal(isMoodPreparation(failed), true);
  assert.equal(isMoodPreparation({ ...failed, failure_reason: 'timeout' }), true);
  assert.equal(isMoodPreparation({ ...failed, failure_reason: 'provider_error' }), true);
  assert.equal(isMoodPreparation({ ...failed, failure_reason: 'raw provider exception' }), false);
});


test('normalized sentence-start dates retain capitalization as the viewing date changes', () => {
  const saved = '{{Date:2026-11-28}} was a busy day. How is {{date:2026-11-29}} going?';
  assert.equal(formatMoodOpening(saved, 'Europe/Belgrade', new Date('2026-11-29T12:00:00Z')),
    'Yesterday was a busy day. How is today going?');
  assert.match(formatMoodOpening(saved, 'Europe/Belgrade', new Date('2026-11-30T12:00:00Z')), /^November 28/);
});

test('rating descriptions preserve grounded context and omit generic redundant questions', async () => {
  const { contextualMoodQuestionText } = await import('../src/features/actions/moodPreparationDomain.ts');
  const preparation = { status: 'ready', opening: { questions: [
    { target: 'energy', text: 'How was your energy?', source_ids: [] },
    { target: 'sleep_quality', text: 'You mentioned restless sleep. How was its quality?', source_ids: ['insight:sleep'] },
  ] } };
  assert.equal(contextualMoodQuestionText(preparation, 'energy', 'Europe/Belgrade'), null);
  assert.equal(contextualMoodQuestionText(preparation, 'sleep_quality', 'Europe/Belgrade'),
    'You mentioned restless sleep. How was its quality?');
  assert.equal(contextualMoodQuestionText(preparation, 'motivation', 'Europe/Belgrade'), null);
});

test('finishing with text still in the reply box keeps the original answer and its question', async () => {
  const { captureReflectionDraft } = await import('../src/features/actions/moodReflectionDomain.ts');
  const values = { mood_value: 0, reflection_answers: [], reflection_draft: '  I stepped outside.  ' };
  const reflection = { generation_id: 'question-1', reply: { kind: 'question', text: 'What stood out?' } };
  const captured = captureReflectionDraft(values, reflection);
  assert.equal(captured.mood_value, 0);
  assert.equal(captured.reflection_draft, null);
  assert.deepEqual(captured.reflection_answers, [
    { question_id: 'question-1', question: 'What stood out?', answer: 'I stepped outside.' },
  ]);
});

test('five submitted turns retain their questions and answers in order', async () => {
  const { captureReflectionDraft } = await import('../src/features/actions/moodReflectionDomain.ts');
  let values = { reflection_answers: [] };
  for (let i = 1; i <= 5; i++) {
    const reflection = { generation_id: `id-${i}`, reply: { kind: 'question', text: `Question ${i}?` } };
    values = captureReflectionDraft({ ...values, reflection_draft: `Reply ${i}` }, reflection);
  }
  assert.deepEqual(values.reflection_answers.map(({ question, answer }) => [question, answer]),
    [1, 2, 3, 4, 5].map(i => [`Question ${i}?`, `Reply ${i}`]));
  assert.deepEqual(captureReflectionDraft({ ...values, reflection_draft: 'Sixth reply' }).reflection_answers,
    values.reflection_answers);
});
test('saved rating questions keep their words and refer to the prior day in past tense', () => {
  const question = 'How do you feel {{date:2026-11-30}}?';
  const day = '2026-11-30';
  const zone = 'Europe/Belgrade';
  const fallback = 'How do you feel today?';
  assert.equal(moodRatingQuestion(question, day, zone, fallback, new Date('2026-11-30T12:00:00Z')), fallback);
  assert.equal(moodRatingQuestion(question, day, zone, fallback, new Date('2026-12-01T12:00:00Z')),
    'How did you feel yesterday?');
  assert.equal(moodRatingQuestion('How did the day feel overall?', day, zone, fallback, new Date('2026-12-01T12:00:00Z')),
    'How did the day feel overall?');
  assert.equal(moodRatingQuestion(null, day, zone, fallback, new Date('2026-12-01T12:00:00Z')), 'How did you feel that day?');
});
