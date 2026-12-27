import assert from 'node:assert/strict';
import test from 'node:test';
import { appNow } from '../src/features/demo/appClock.ts';
import { calendarDateValue } from '../src/features/journey/upcomingSessionDateTime.ts';
import { createWaveConversation } from '../src/features/shell/waveConversation.ts';
import { moodReceipt, practiceReceipt, receiptSummary, savedInstead, savedPracticeDraft, savedTodoReport, todoReceipt } from '../src/features/shell/waveReceipt.ts';
import { answeredWith, leftLine, moodLines, practiceDone, practiceLines, practiceOpening, savedLine, todoQuestion } from '../src/features/shell/waveTool.ts';
import { breathedData, newPracticeData } from '../src/features/actions/practiceFlowDomain.ts';

const today = '2026-12-27';
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const reply = (message, extra = {}) => json({ message, waiting: false, changed: false, can_skip: false, destination: null, action_id: null, ...extra });
const receipt = { kind: 'mood', action_id: 'mood-1', entry_id: 'e1', title: 'Record mood' };

function setup(...answers) {
  const posts = [];
  const forgotten = [];
  let ids = 0;
  let time = 0;
  const chat = createWaveConversation({
    newId: () => `run-${++ids}`, now: () => time, onForget: id => forgotten.push(id),
    post: async (runId, body) => {
      posts.push({ runId, ...body });
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return typeof answer === 'function' ? answer() : answer;
    },
  });
  return { chat, posts, forgotten, advance: ms => { time += ms; } };
}
const texts = chat => chat.get().messages.map(item => item.tool ? `[${item.tool.kind}${item.tool.folded ? ' folded' : ''}]` : item.text);
const openMood = (chat, words) => {
  const id = chat.startTool({ kind: 'mood', actionId: 'mood-1' }, words);
  chat.describeTool(id, { text: 'How do you feel today?', title: 'Mood check-in', day: today });
  return id;
};

test('a check-in opens as the newest turn and sends nothing', async t => {
  const { chat, posts } = setup(reply('Hi.'));
  t.after(chat.dispose);
  await chat.send({ message: 'Hello' });
  openMood(chat, 'Record my mood');
  assert.deepEqual(texts(chat), ['Hello', 'Hi.', 'Record my mood', '[mood]']);
  assert.equal(posts.length, 1);
});

test('talking to Moodi folds the open check-in, and picking it up brings it back to the end', async t => {
  const { chat, posts } = setup(reply('Two things today.'), reply('Sure.'));
  t.after(chat.dispose);
  const id = openMood(chat, 'Record my mood');
  await chat.send({ message: 'What is in my plan?' });
  assert.deepEqual(texts(chat), ['Record my mood', '[mood folded]', 'What is in my plan?', 'Two things today.']);
  assert.deepEqual(posts[0].history, [{ role: 'user', text: 'Record my mood' }, { role: 'assistant', text: 'How do you feel today?' }]);
  chat.resumeTool(id);
  assert.deepEqual(texts(chat), ['Record my mood', 'What is in my plan?', 'Two things today.', '[mood]']);
  assert.equal(chat.get().messages.at(-1).id, id, 'the same check-in, so its answers stay mounted');
  assert.equal(chat.get().messages.at(-1).tool.opened, 2);
});

test('a reply that was on its way lands above the check-in opened meanwhile', async t => {
  let answer;
  const { chat } = setup(() => new Promise(resolve => { answer = () => resolve(reply('Here you go.')); }));
  t.after(chat.dispose);
  const sending = chat.send({ message: 'Hello' });
  openMood(chat);
  answer();
  await sending;
  assert.deepEqual(texts(chat), ['Hello', 'Here you go.', '[mood]']);
});

test('answers to a check-in stay out of the chat history, its question and result do not', async t => {
  const { chat, posts } = setup(reply('Yes.'));
  t.after(chat.dispose);
  const id = openMood(chat, 'Record my mood');
  const values = { relevant_date: calendarDateValue(appNow()), mood_value: 6, mood_label: null, energy_value: 3, reflection_answers: [{ question_id: 'q', question: 'What helped?', answer: 'A private thing' }] };
  chat.endTool(id, [...moodLines(values, { introduction: 'You said mornings were hard.', prompt: 'How do you feel today?', ratings: [{ label: 'Energy' }], step: 'review', timeZone: 'UTC' }),
    savedLine('Logged today’s mood.', receipt)]);
  assert.deepEqual(texts(chat), ['Record my mood', 'You said mornings were hard.', 'How do you feel today?', '6/10', 'How was your energy?', 'Energy 3/10', 'What helped?',
    'A private thing', 'Logged today’s mood.']);
  await chat.send({ message: 'Did you save it?' });
  assert.deepEqual(posts[0].history.map(item => item.text), ['Record my mood', 'How do you feel today?', 'Logged today’s mood.']);
  assert.doesNotMatch(JSON.stringify(posts), /private thing|6\/10|mornings/);
});

test('after a check-in saves, the next words start a new run with the same history', async t => {
  const { chat, posts, forgotten } = setup(reply('Hi.'), reply('Yes.'), reply('Good.'));
  t.after(chat.dispose);
  await chat.send({ message: 'Hello' });
  const id = openMood(chat);
  chat.endTool(id, [savedLine('Logged today’s mood.', receipt)]);
  await chat.send({ message: 'Did you save it?' });
  await chat.send({ message: 'Thanks' });
  assert.deepEqual(posts.map(item => [item.runId, item.sequence]), [['run-1', 1], ['run-2', 1], ['run-2', 2]]);
  assert.deepEqual(forgotten, ['run-1']);
  assert.equal(posts[1].history.length, 3);
});

test('a check-in opened from a reminder keeps that reminder’s run, so typed words count for its day', async t => {
  const reminder = { kind: 'practice', reminder_id: 'r1', action_id: 'a1', local_date: today, time_zone: 'UTC' };
  const { chat, posts } = setup(reply('Ready to breathe?', { offer: { id: 'o1', kind: 'reminder', choices: [] } }), reply('Log it?'));
  t.after(chat.dispose);
  await chat.openReminder(reminder);
  chat.startTool({ kind: 'practice', actionId: 'a1' }, 'Practice now');
  await chat.send({ message: 'I already did it' });
  assert.deepEqual(posts.map(item => [item.runId, item.sequence]), [['run-1', 1], ['run-1', 2]]);
});

test('an unfinished check-in is never archived, and the rest of the chat still can be', async t => {
  const { chat, posts, advance } = setup(reply('Hi.'), json({ detail: { code: 'wave_chat_archived' } }, 409), reply('New chat.'));
  t.after(chat.dispose);
  const id = openMood(chat);
  await chat.send({ message: 'Hello' });
  advance(60 * 60 * 1000);
  assert.equal(chat.archiveIfIdle(), false);
  await chat.send({ message: 'Still there?' });
  assert.deepEqual(texts(chat), ['[mood folded]', 'Still there?', 'New chat.']);
  assert.deepEqual(posts.at(-1).history, []);
  chat.endTool(id);
  advance(60 * 60 * 1000);
  assert.equal(chat.archiveIfIdle(), true);
  assert.deepEqual(texts(chat), []);
});

test('put away without a result, only the question stays, and a check-in that never opened leaves nothing', t => {
  const { chat } = setup();
  t.after(chat.dispose);
  chat.endTool(openMood(chat, 'Record my mood'));
  assert.deepEqual(texts(chat), ['Record my mood', 'How do you feel today?']);
  chat.endTool(chat.startTool({ kind: 'todo', actionId: 't1' }));
  assert.deepEqual(texts(chat), ['Record my mood', 'How do you feel today?']);
  chat.endTool('gone', [savedLine('Logged.', receipt)]);
  assert.equal(chat.get().messages.length, 2, 'a check-in ends once');
});

test('there is one check-in at a time, and starting over removes it', t => {
  const { chat } = setup();
  t.after(chat.dispose);
  openMood(chat);
  chat.startTool({ kind: 'practice', actionId: 'a1' });
  assert.deepEqual(texts(chat), ['[practice]']);
  chat.reset();
  assert.deepEqual(texts(chat), []);
});

test('a long chat drops its oldest words, never the open check-in', async t => {
  const { chat } = setup(...Array.from({ length: 40 }, (_, index) => reply(`Reply ${index}`)));
  t.after(chat.dispose);
  openMood(chat);
  for (let index = 0; index < 40; index++) await chat.send({ message: `Words ${index}` });
  assert.equal(chat.get().messages[0].tool.kind, 'mood');
  assert.equal(chat.get().messages.at(-1).text, 'Reply 39');
});

test('“Try again” removes the failed line it belongs to', async t => {
  const { chat, posts } = setup(new Error('lost'), reply('Hi.'));
  t.after(chat.dispose);
  openMood(chat);
  await chat.send({ message: 'Hello' });
  await chat.retry();
  assert.deepEqual(texts(chat), ['[mood folded]', 'Hello', 'Hi.']);
  assert.equal(posts[1].sequence, posts[0].sequence);
});

test('receipts come only from confirmed records', () => {
  const values = { relevant_date: today, mood_value: 6, mood_label: null, energy_value: 3, sleep_quality_value: null, motivation_value: null };
  const entry = { id: 'e1', action_id: 'mood-1', status: 'confirmed', values };
  assert.deepEqual(receiptSummary(moodReceipt(entry), today), { title: 'Mood logged', detail: 'Mood 6/10 · Energy 3/10 · Today', entry: 'mood:e1' });
  assert.equal(moodReceipt({ ...entry, status: 'draft' }), null);

  const action = { settings: { technique: 'box breathing', exact_task: 'Breathe each evening' } };
  const attempt = { id: 'p1', action_id: 'a1', status: 'confirmed', relevant_date: today, outcome: 'stopped_early', actual_minutes: 1 };
  assert.deepEqual(receiptSummary(practiceReceipt(action, attempt), today),
    { title: 'Box breathing', detail: 'Stopped early · 1 min · Today', entry: 'practice:p1' });
  // One the guide timed is as exact here as in Journey. One that was corrected keeps the person's minutes.
  const length = values => receiptSummary(practiceReceipt(action, { ...attempt, timer_used: true, timer_elapsed_seconds: 25, ...values }), today).detail;
  assert.equal(length({ actual_minutes: 0.5 }), 'Stopped early · 25 sec · Today');
  assert.equal(length({ actual_minutes: 5 }), 'Stopped early · 5 min · Today');
  assert.equal(length({ outcome: 'skipped', actual_minutes: null }), 'Skipped · Today');
  assert.equal(practiceReceipt(action, { ...attempt, status: 'draft' }), null);

  const outcome = { id: 'o1', outcome: 'skipped', relevant_date: today, occurrence_date: today, note: null, recorded_at: '' };
  const todo = { id: 't1', title: 'Send the form', settings: { exact_task: 'Send the form' }, outcomes: [outcome] };
  assert.deepEqual(receiptSummary(todoReceipt(todo, today), today), { title: 'Send the form', detail: 'Not done · Today', entry: `todo:t1:${today}` });
  assert.equal(todoReceipt(todo, null), null, 'another occurrence has its own outcome');
});

test('a mood check-in reads as a conversation up to the step it is on', () => {
  const values = { relevant_date: calendarDateValue(appNow()), mood_value: 0, mood_label: null, energy_value: null, sleep_quality_value: null, motivation_value: null, reflection_answers: [] };
  const lines = step => moodLines(values, { prompt: 'How do you feel today?', ratings: [{ label: 'Energy' }, { label: 'Motivation' }], step, timeZone: 'UTC' })
    .map(item => item.text);
  assert.deepEqual(lines('mood'), ['How do you feel today?']);
  assert.deepEqual(lines('additional_ratings'), ['How do you feel today?', '0/10', 'Want to rate these too?']);
  assert.deepEqual(lines('reflection'), ['How do you feel today?', '0/10', 'Want to rate these too?', 'Skip']);
  // An earlier day is named, because the question itself only says “that day”.
  const earlier = moodLines({ ...values, relevant_date: '2020-01-01' }, { introduction: 'Call for help now.', prompt: 'How did you feel that day?',
    ratings: [], step: 'mood', timeZone: 'UTC' }).map(item => item.text);
  assert.equal(earlier[0], 'Call for help now.');
  assert.match(earlier[1], /^This is for .*Jan 1\.$/);
  assert.equal(earlier[2], 'How did you feel that day?');
});

test('practice wording names the plan and the measured time, and claims nothing else', () => {
  assert.equal(practiceOpening({ technique: 'Box breathing', duration_minutes: 2 }, true),
    'Your plan has 2 minutes of box breathing. Start when you’re ready.');
  assert.equal(practiceOpening({ technique: null, duration_minutes: null }, true), 'Your plan has breathing practice. Start when you’re ready.');
  assert.equal(practiceOpening({ technique: 'PMR', duration_minutes: 1 }, false), 'Your plan has 1 minute of PMR. Start when you’re ready.');
  const done = (seconds, breathing = true, timed = true) => practiceDone({ timer_used: timed, timer_elapsed_seconds: seconds }, 2, breathing);
  assert.equal(done(128), 'That’s 2 minutes done.');
  assert.equal(done(20), 'You did 20 sec.', 'leaving the guide early is not a finished practice');
  assert.equal(done(400, false), 'You did 6 min 40 sec.', 'a plain timer has no end to reach');
  assert.equal(done(0), null);
  assert.equal(done(0, true, false), null);
  assert.equal(todoQuestion('Send the form'), 'How did it go with “Send the form”?');
  assert.equal(todoQuestion('Send the form', 'partly_completed'), 'You partly completed “Send the form”. How is it now?');
  assert.equal(answeredWith('Completed', ' Felt easier ').text, 'Completed. Felt easier');
  assert.equal(answeredWith('Completed', '  ').text, 'Completed');
  assert.equal(leftLine(true).text, 'Okay. I’ve kept your draft for later.');
  assert.equal(leftLine(false).text, 'Okay, not now.');
});

const settings = { technique: 'Box breathing', duration_minutes: 2 };
const opening = 'Your plan has 2 minutes of box breathing. Start when you’re ready.';
const breath = { outcome: 'completed', minutes: 2, seconds: 128 };
const practice = (data, step, { breathing = true, justBreathed = true } = {}) =>
  practiceLines(data, { settings, breathing, step, justBreathed }).map(line => `${line.role === 'user' ? '> ' : ''}${line.text}`);

test('a guided breath asks once before and once after, on the scale where 10 is relaxed', () => {
  const asked = 'Before we start, how do you feel?';
  const now = 'That’s 2 minutes done. How do you feel now?';
  assert.deepEqual(practice(newPracticeData(), 'agreement'), [opening]);
  assert.deepEqual(practice(newPracticeData(), 'before'), [opening, asked]);
  // Rated 3 before and 6 after. What is stored is the tension: 7, then 4.
  const draft = breathedData(newPracticeData(), breath, 7);
  assert.deepEqual(practice(draft, 'tension'), [opening, asked, '> 3/10', now]);
  assert.deepEqual(practice({ ...draft, tension_after: 4 }, 'outcome'), [opening, asked, '> 3/10', now, '> 6/10', 'Does this look right?']);
  assert.deepEqual(practice(draft, 'tension', { justBreathed: false }).at(-1), 'That’s 2 minutes done. How did you feel afterward?', 'A draft opened later is not “now”');
});

test('a skipped rating leaves no question behind and no answer that was never given', () => {
  const stopped = breathedData(newPracticeData(), { outcome: 'stopped_early', minutes: 0.5, seconds: 20 }, null);
  assert.deepEqual(practice(stopped, 'tension'), [opening, 'You did 20 sec. How do you feel now?']);
  assert.deepEqual(practice(stopped, 'outcome'), [opening, 'You did 20 sec. Does this look right?']);
  assert.deepEqual(practice({ ...stopped, tension_after: 10 }, 'outcome').slice(1), ['You did 20 sec. How do you feel now?', '> 0/10', 'Does this look right?'], 'Zero is an answer');
});

test('a practice Moodi did not guide is only asked how it went', () => {
  const told = { ...newPracticeData(), outcome: 'completed', tension_before: 7, tension_after: 4 };
  assert.deepEqual(practice(told, 'outcome'), [opening, 'How did it go?'], 'Recalled ratings are never written as something said before');
  assert.deepEqual(practice({ ...told, timer_used: true, timer_elapsed_seconds: 400 }, 'outcome', { breathing: false }).at(-1), 'You did 6 min 40 sec. How was it?');
  // Saved before this screen existed: the guide ran, and both ratings were given afterward.
  assert.deepEqual(practice({ ...breathedData(newPracticeData(), breath, null), tension_before: 7 }, 'review'), [opening, 'That’s 2 minutes done. How was it?']);
});

test('only a receipt for the same entry replaces an open check-in', () => {
  const tool = { kind: 'practice', actionId: 'a1', day: today };
  const saved = { kind: 'practice', action_id: 'a1', day: today, occurrence_date: null };
  assert.equal(savedInstead(saved, tool), true);
  assert.equal(savedInstead({ ...saved, kind: 'reminder' }, tool), false, 'Its reminder moved. Nothing was logged');
  assert.equal(savedInstead({ ...saved, day: '2026-12-26' }, tool), false, 'Yesterday was logged. Today is still open');
  assert.equal(savedInstead({ ...saved, action_id: 'a2' }, tool), false);
  assert.equal(savedInstead(null, tool), false);
  // A repeating to-do is one occurrence. One that does not repeat is done whenever it was reported.
  const todo = { kind: 'todo', action_id: 't1', day: today, occurrence_date: '2026-12-25' };
  assert.equal(savedInstead(todo, { kind: 'todo', actionId: 't1', day: '2026-12-25' }), true);
  assert.equal(savedInstead(todo, { kind: 'todo', actionId: 't1', day: today }), false);
  assert.equal(savedInstead({ ...todo, occurrence_date: null }, { kind: 'todo', actionId: 't1', day: null }), true);
});

test('a suspended to-do matches a saved outcome by action and the date being edited', () => {
  const earlier = '2026-12-25';
  const receipt = { kind: 'todo', action_id: 't1', entry_id: 'entry', day: today, occurrence_date: null, outcome: 'completed' };
  assert.equal(savedTodoReport(receipt, 't1', today, false), true);
  assert.equal(savedTodoReport(receipt, 't1', '', false), false);
  assert.equal(savedTodoReport(receipt, 't2', today, false), false);
  assert.equal(savedTodoReport(receipt, 't1', earlier, false), false);
  assert.equal(savedTodoReport({ ...receipt, entry_id: null }, 't1', today, false), false);
  assert.equal(savedTodoReport({ ...receipt, outcome: null }, 't1', today, false), false);
  assert.equal(savedTodoReport(receipt, 't1', today, true), false, 'A recurring to-do needs an occurrence');
  const recurring = { ...receipt, occurrence_date: earlier };
  assert.equal(savedTodoReport(recurring, 't1', today, true), false, 'The receipt is for a different occurrence');
  assert.equal(savedTodoReport(recurring, 't1', earlier, true), true);
});

test('a suspended practice matches only its saved draft id and action', () => {
  const receipt = { kind: 'practice', action_id: 'a1', entry_id: 'first', day: today, outcome: 'completed' };
  assert.equal(savedPracticeDraft(receipt, 'a1', 'first'), true);
  assert.equal(savedPracticeDraft(receipt, 'a1', 'second'), false);
  assert.equal(savedPracticeDraft(receipt, 'a2', 'first'), false);
  assert.equal(savedPracticeDraft(receipt, 'a1', null), false);
  assert.equal(savedPracticeDraft({ ...receipt, outcome: null }, 'a1', 'first'), false);
});
