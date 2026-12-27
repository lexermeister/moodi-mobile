import assert from 'node:assert/strict';
import { test } from 'node:test';
import { moodCheckInView, savedMoodFeelings, savedMoodSummary } from '../src/features/actions/moodEntryPresentation.ts';

test('shows a saved summary when it adds context beyond the existing ratings', () => {
  const values = { mood_value: 5, energy_value: 0 };
  for (const text of ['Mood 5/10', 'Mood: 5 out of 10.', 'Mood 5/10 · Energy 0/10']) {
    assert.equal(savedMoodSummary({ values, ai_summary: { status: 'ready', text } }), null);
  }
  assert.equal(savedMoodSummary({ values, ai_summary: { status: 'pending', text: null } }), null);
  assert.equal(savedMoodSummary({ values, ai_summary: { status: 'ready', text: ' Lunch outside helped. ' } }),
    'Lunch outside helped.');
});

// Every person and event here is fictional.
const zone = 'America/New_York';
const now = new Date('2026-12-28T17:00:00Z');
const view = (values, rest = {}) => moodCheckInView({ values, ...rest }, zone, now);
const answered = (...answers) => ({ reflection_answers: answers.map(([question, answer], index) =>
  ({ question_id: question && `q${index}`, question, answer })) });

test('a check-in has one summary, and its questions and answers stay whole behind it', () => {
  const values = {
    mood_value: 9, ...answered(['What stood out {{date:2026-12-27}}?', 'Dinner with old friends. It really lifted my mood.'],
      ['What felt different about that evening?', ' Nobody rushed. ']),
  };
  assert.deepEqual(view(values, { ai_summary: { status: 'ready', text: 'An unhurried dinner with old friends lifted your mood.' } }), {
    summary: 'An unhurried dinner with old friends lifted your mood.',
    note: null,
    conversation: [
      { label: 'What stood out yesterday?', text: 'Dinner with old friends. It really lifted my mood.' },
      { label: 'What felt different about that evening?', text: 'Nobody rushed.' },
    ],
  });
});

test('a stored date reads as a date in every question, close by or long ago', () => {
  const labels = day => view(answered([`How was {{date:${day}}}?`, 'Slow.'])).conversation[0].label;
  assert.equal(labels('2026-12-28'), 'How was today?');
  assert.equal(labels('2026-12-27'), 'How was yesterday?');
  assert.doesNotMatch(labels('2026-11-02'), /[{}]/);
  assert.match(labels('2026-11-02'), /2/);
  const note = view({ session_note: 'Talk about {{date:2026-12-27}}.' }).note;
  assert.equal(note, 'Talk about yesterday.');
});

test('without a summary from Moodi, the person’s own words stand in for it', () => {
  const values = answered(['What shaped your mood?', 'Work was long, but a friend called'], ['How did that feel?', 'Lighter.']);
  for (const ai_summary of [undefined, null, { status: 'pending', text: null }, { status: 'unavailable', text: null }]) {
    assert.equal(view(values, { ai_summary }).summary, 'Work was long, but a friend called. Lighter.');
  }
  assert.equal(view({ context: 'Lunch outside helped.', ...answered([null, 'Lunch outside helped.']) }).summary, 'Lunch outside helped.');
  assert.equal(view({ feelings: ['Calm'], custom_feeling: ' Hopeful ' }).summary, 'Calm, Hopeful');
  assert.deepEqual(view({ mood_value: 7, energy_value: 3 }), { summary: null, note: null, conversation: [] });
});

test('own words standing in for a summary stay short, and nothing is lost', () => {
  const long = 'I walked by the river and it was quiet. '.repeat(12).trim();
  const { summary, conversation } = view(answered(['What helped?', long]));
  assert.ok([...summary].length <= 240, `${summary.length}`);
  assert.match(summary, /\w…$/);
  assert.ok(long.startsWith(summary.slice(0, -1)));
  assert.equal(conversation[0].text, long);
  assert.doesNotMatch(view({ context: '🌧️'.repeat(200) }).summary, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
});

test('there is no conversation to open when the summary already shows all of it', () => {
  assert.deepEqual(view({ context: 'Lunch outside helped.' }).conversation, []);
  assert.equal(view({ context: 'Lunch outside helped.' }, { ai_summary: { status: 'ready', text: 'Lunch helped.' } }).conversation.length, 1);
  // A question gives the answer its meaning, so it stays within reach.
  assert.equal(view(answered(['What helped?', 'Lunch.'])).conversation.length, 1);
});

test('a note the person wrote for their session is shown when it says something of its own', () => {
  const summary = { ai_summary: { status: 'ready', text: 'A walk helped you settle after work.' } };
  assert.equal(view({ session_note: ' Ask about sleep. ' }, summary).note, 'Ask about sleep.');
  // The same words twice are one paragraph too many.
  assert.equal(view({ session_note: 'a walk helped you settle after work' }, summary).note, null);
  assert.equal(view({ session_note: 'Slept badly.', ...answered([null, 'Slept badly.']) }).note, null);
  assert.equal(view({ session_note: ' ' }, summary).note, null);
  assert.equal(view({ session_note_draft: 'Unfinished' }, summary).note, null);
});

test('a note Moodi once suggested never sits beside the summary, and stays in the conversation', () => {
  const entry = {
    ai_summary: { status: 'ready', text: 'A walk helped you settle after work.' },
    ai_reflection: { status: 'ready', reply: { kind: 'note', text: 'A walk after work helped me feel settled.' } },
  };
  const kept = { session_note: 'A walk after work helped me feel settled.', ...answered(['What helped?', 'A walk.']) };
  assert.deepEqual(view(kept, entry), {
    summary: 'A walk helped you settle after work.', note: null,
    conversation: [{ label: 'What helped?', text: 'A walk.' },
      { label: 'Note Moodi suggested', text: 'A walk after work helped me feel settled.' }],
  });
  // Once they changed it, the words are theirs.
  assert.equal(view({ ...kept, session_note: 'The walk helped. I want to keep it.' }, entry).note, 'The walk helped. I want to keep it.');
  // A suggestion they turned down was never saved.
  assert.equal(JSON.stringify(view({ ...kept, session_note: null }, entry)).includes('settled'), false);
});

test('older check-ins keep every saved field within reach and leave out unfinished words', () => {
  const values = {
    context: 'Lunch outside helped.',
    ...answered([null, 'Lunch outside helped.'], ['What made it easier?', ' I sat with a friend. '], ['Skipped question', ' ']),
    thoughts: 'I felt less stuck.\nI can try that again.', actions_taken: 'I put my phone away.',
    feelings: ['Calm'], custom_feeling: ' Hopeful ', feeling_intensity: 6, reflection_draft: 'Unfinished',
  };
  assert.deepEqual(view(values).conversation, [
    { label: 'What was happening', text: 'Lunch outside helped.' },
    { label: 'What made it easier?', text: 'I sat with a friend.' },
    { label: 'Thoughts', text: 'I felt less stuck.\nI can try that again.' },
    { label: 'What you did', text: 'I put my phone away.' },
    { label: 'Feelings', text: 'Calm, Hopeful · 6/10' },
  ]);
  assert.equal(savedMoodFeelings(values), 'Calm, Hopeful');
});

test('both ways of checking in, and Journey, take what they show from here', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = path => readFile(new URL(`../src/features/${path}`, import.meta.url), 'utf8');
  for (const path of ['actions/MoodEntryWizard.tsx', 'shell/WaveMoodTool.tsx']) {
    const text = await source(path);
    assert.match(text, /<MoodConversationSummary\b/, path);
    assert.doesNotMatch(text, /session_note|next session/i, `${path} adds no note of its own`);
  }
  for (const path of ['actions/MoodConversationSummary.tsx', 'actions/MoodEntryDetail.tsx']) assert.match(await source(path), /moodCheckInView\(/, path);
});
