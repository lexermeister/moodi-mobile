import assert from 'node:assert/strict';
import { test } from 'node:test';
import { savedMoodFeelings, savedMoodNotes, savedMoodSummary } from '../src/features/actions/moodEntryPresentation.ts';

test('shows a saved summary when it adds context beyond the existing ratings', () => {
  const values = { mood_value: 5, energy_value: 0 };
  for (const text of ['Mood 5/10', 'Mood: 5 out of 10.', 'Mood 5/10 · Energy 0/10']) {
    assert.equal(savedMoodSummary({ values, ai_summary: { status: 'ready', text } }), null);
  }
  assert.equal(savedMoodSummary({ values, ai_summary: { status: 'pending', text: null } }), null);
  assert.equal(savedMoodSummary({ values, ai_summary: { status: 'ready', text: ' Lunch outside helped. ' } }),
    'Lunch outside helped.');
});

test('reads saved words with their context and leaves out unfinished notes', () => {
  const values = {
    context: 'Lunch outside helped.',
    reflection_answers: [
      { question: null, answer: 'Lunch outside helped.' },
      { question: 'What made it easier?', answer: ' I sat with a friend. ' },
      { question: 'Skipped question', answer: ' ' },
    ],
    thoughts: 'I felt less stuck.\nI can try that again.',
    actions_taken: 'I put my phone away.',
    feelings: ['Calm'], custom_feeling: ' Hopeful ', reflection_draft: 'Unfinished',
  };
  assert.deepEqual(savedMoodNotes(values), [
    { label: 'What was happening', text: 'Lunch outside helped.' },
    { label: 'What made it easier?', text: 'I sat with a friend.' },
    { label: 'Thoughts', text: 'I felt less stuck.\nI can try that again.' },
    { label: 'What you did', text: 'I put my phone away.' },
  ]);
  assert.equal(savedMoodFeelings(values), 'Calm, Hopeful');
});
