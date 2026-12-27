import assert from 'node:assert/strict';
import test from 'node:test';
import { createWaveConversation } from '../src/features/shell/waveConversation.ts';

const reply = (message, values = {}) => ({ message, archive_after: null, waiting: false, changed: false, can_skip: false,
  destination: null, action_id: null, offer: null, receipt: null, failed: false, ...values });
const json = (value, status = 200) => new Response(JSON.stringify(value), { status });
const conflict = detail => json({ detail }, 409);
const consent = { id: 'offer-1', kind: 'mood_consent', choices: [
  { id: 'log_mood', label: 'Log mood', role: 'accept' }, { id: 'not_now', label: 'Not now', role: 'decline' }] };

function setup(...answers) {
  const posts = [];
  let ids = 0;
  let time = 0;
  const chat = createWaveConversation({
    newId: () => `run-${++ids}`,
    now: () => time,
    post: async (runId, body) => {
      posts.push({ runId, ...body });
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return typeof answer === 'function' ? answer() : answer;
    },
  });
  return { chat, posts, advance: ms => { time += ms; } };
}
const texts = chat => chat.get().messages.map(item => item.text);

test('a reply keeps its choices, receipt and skip beside its own words', async t => {
  const receipt = { kind: 'mood', title: 'Mood', mood_value: 8 };
  const { chat, posts } = setup(json(reply('Log that as today’s mood?', { waiting: true, can_skip: true, offer: consent })),
    json(reply('Logged.', { changed: true, receipt })));
  t.after(chat.dispose);
  await chat.send({ message: 'I feel calm' });
  assert.deepEqual(chat.get().messages.at(-1).offer, consent);
  assert.equal(chat.get().messages.at(-1).canSkip, true);
  await chat.send({ message: 'Log mood', choice: { offer_id: 'offer-1', choice_id: 'log_mood' } });
  assert.deepEqual(posts[1].choice, { offer_id: 'offer-1', choice_id: 'log_mood' });
  assert.deepEqual(posts.map(item => [item.runId, item.sequence]), [['run-1', 1], ['run-1', 2]]);
  assert.deepEqual(posts[1].history, [{ role: 'user', text: 'I feel calm' }, { role: 'assistant', text: 'Log that as today’s mood?' }]);
  assert.deepEqual(chat.get().messages.at(-1).receipt, receipt);
  assert.deepEqual(texts(chat), ['I feel calm', 'Log that as today’s mood?', 'Log mood', 'Logged.']);
});

for (const [name, values] of [['shows', { sources: ['note:1'], recalled: true }], ['only draws on', { recalled: true }]]) test(`a reply that ${name} saved records stays on screen but is never sent back`, async t => {
  const recalled = 'Your note · December 16\n• I told Omar';
  const { chat, posts } = setup(json(reply(recalled, values)), new Error('offline'),
    json(reply('Glad to help.')), json(reply('Bye.')));
  t.after(chat.dispose);
  await chat.send({ message: 'What did I say about Omar?' });
  await chat.send({ message: 'Thanks' });
  await chat.retry();
  await chat.send({ message: 'Bye' });
  assert.equal(texts(chat)[1], recalled);
  assert.ok(!JSON.stringify(posts).includes('I told Omar'));
  const before = [{ role: 'user', text: 'What did I say about Omar?' }, { role: 'assistant', text: 'Moodi used saved records here.' }];
  assert.deepEqual(posts.slice(1, 3).map(item => item.history), [before, before]);
  assert.deepEqual(posts[3].history, [...before, { role: 'user', text: 'Thanks' }, { role: 'assistant', text: 'Glad to help.' }]);
});

test('a second tap while Moodi replies sends nothing', async t => {
  let release;
  const { chat, posts } = setup(() => new Promise(resolve => { release = () => resolve(json(reply('Saved.'))); }));
  t.after(chat.dispose);
  const first = chat.send({ message: 'Log mood' });
  assert.equal(await chat.send({ message: 'Log mood' }), undefined);
  assert.equal(chat.get().busy, true);
  release();
  await first;
  assert.equal(posts.length, 1);
  assert.equal(chat.get().busy, false);
  assert.deepEqual(texts(chat), ['Log mood', 'Saved.']);
});

test('a lost connection retries the same turn, so nothing is saved or shown twice', async t => {
  const { chat, posts } = setup(new Error('offline'),
    conflict({ code: 'wave_turn_handled', reply: reply('Logged your walk.', { changed: true }) }));
  t.after(chat.dispose);
  assert.equal(await chat.send({ message: 'I finished my walk' }), undefined);
  assert.equal(chat.get().messages.at(-1).failed, true);
  const result = await chat.retry();
  assert.equal(result.changed, true);
  assert.deepEqual(posts.map(item => item.sequence), [1, 1]);
  assert.deepEqual(posts.map(item => item.message), ['I finished my walk', 'I finished my walk']);
  assert.deepEqual(texts(chat), ['I finished my walk', 'Logged your walk.']);
});

test('a turn the server could not finish retries as a new turn and keeps the open question', async t => {
  const { chat, posts } = setup(json(reply('I couldn’t finish that. Try again.', { failed: true, offer: consent })),
    json(reply('Logged.', { changed: true })));
  t.after(chat.dispose);
  await chat.send({ message: 'Log mood', choice: { offer_id: 'offer-1', choice_id: 'log_mood' } });
  assert.deepEqual(chat.get().messages.at(-1).offer, consent);
  await chat.retry();
  assert.deepEqual(posts.map(item => item.sequence), [1, 2]);
  assert.deepEqual(posts[1].choice, posts[0].choice);
  assert.deepEqual(texts(chat), ['Log mood', 'Logged.']);
});

test('a stored failure is tried again with its own turn', async t => {
  const { chat, posts } = setup(new Error('offline'),
    conflict({ code: 'wave_turn_handled', reply: reply('I couldn’t finish that. Try again.', { failed: true }) }), json(reply('Done.')));
  t.after(chat.dispose);
  await chat.send({ message: 'Hello' });
  await chat.retry();
  assert.deepEqual(posts.map(item => item.sequence), [1, 1, 2]);
  assert.deepEqual(texts(chat), ['Hello', 'Done.']);
});

test('moving on after a failure leaves the failure out of what Moodi reads', async t => {
  const { chat, posts } = setup(new Error('offline'), json(reply('Hi.')));
  t.after(chat.dispose);
  await chat.send({ message: 'Hello' });
  await chat.send({ message: 'Are you there?' });
  assert.deepEqual(posts[1].history, [{ role: 'user', text: 'Hello' }]);
  assert.equal(await chat.retry(), undefined);
  assert.equal(posts.length, 2);
});

test('an archived chat sends the words again but never an old choice', async t => {
  const archived = () => conflict({ code: 'wave_chat_archived' });
  const { chat, posts } = setup(json(reply('Hi.')), archived(), json(reply('Fresh start.')), archived());
  t.after(chat.dispose);
  await chat.send({ message: 'Hello' });
  await chat.send({ message: 'My day was fine' });
  assert.deepEqual(posts.map(item => [item.runId, item.sequence]), [['run-1', 1], ['run-1', 2], ['run-2', 1]]);
  assert.deepEqual(posts[2].history, []);
  assert.deepEqual(texts(chat), ['My day was fine', 'Fresh start.']);
  assert.equal(await chat.send({ message: 'Log mood', choice: { offer_id: 'offer-1', choice_id: 'log_mood' } }), undefined);
  assert.equal(posts.length, 4);
  assert.deepEqual(texts(chat), []);
  assert.equal(chat.get().archived, true);
  assert.equal(chat.get().busy, false);
});

test('an idle chat archives on this device, keeps unsent words and drops a late choice', async t => {
  const { chat, posts, advance } = setup(json(reply('Log it?', { offer: consent })));
  t.after(chat.dispose);
  await chat.send({ message: 'I feel calm' });
  chat.setDraft('Also, I');
  advance(5 * 60_000);
  assert.equal(await chat.send({ message: 'Don’t log it', cancel: true }), undefined);
  assert.equal(posts.length, 1);
  assert.deepEqual(chat.get().messages, []);
  assert.equal(chat.get().archived, true);
  assert.equal(chat.get().draft, 'Also, I');
});

test('an activity opened from Today asks first, and one from a suggestion shows the words tapped', async t => {
  const { chat, posts } = setup(json(reply('How did it go?')), json(reply('How did it go?')));
  t.after(chat.dispose);
  await chat.send({ message: 'Open an activity check-in', activityActionId: 'walk', timeZone: 'Asia/Tokyo', quiet: true });
  assert.deepEqual(texts(chat), ['How did it go?']);
  assert.equal(posts[0].activity_action_id, 'walk');
  assert.equal(posts[0].time_zone, 'Asia/Tokyo');
  await chat.send({ message: 'Log my walk', activityActionId: 'walk' });
  assert.deepEqual(texts(chat), ['How did it go?', 'Log my walk', 'How did it go?']);
});

test('reset forgets the chat and ignores a reply that arrives late', async t => {
  let release;
  const { chat } = setup(() => new Promise(resolve => { release = () => resolve(json(reply('Late.'))); }));
  t.after(chat.dispose);
  const sent = chat.send({ message: 'Hello' });
  chat.setDraft('More');
  chat.reset();
  release();
  assert.equal(await sent, undefined);
  assert.deepEqual(chat.get(), { messages: [], busy: false, archived: false, draft: '' });
});

const walk = { kind: 'activity', reminder_id: 'walk-today', action_id: 'walk', local_date: '2026-12-26', time_zone: 'Europe/Belgrade' };
const walkOffer = { id: 'offer-2', kind: 'outcome', choices: [
  { id: 'completed', label: 'Finished', role: 'option' },
  { id: 'open_reminder', label: 'Open activity', role: 'option', kind: 'activity', destination: 'activity', action_id: 'walk' }] };
const walkOpening = () => json(reply('10-minute walk', { waiting: true, offer: walkOffer }));

test('a reminder sends only its identity and shows Moodi speaking first', async t => {
  const { chat, posts } = setup(walkOpening());
  t.after(chat.dispose);
  assert.equal(await chat.openReminder(walk), true);
  const { message, reminder, history, choice, cancel, activity_action_id: activity } = posts[0];
  assert.deepEqual({ message, reminder, history, choice, cancel, activity },
    { message: 'Open reminder', reminder: walk, history: [], choice: undefined, cancel: false, activity: undefined });
  const [opening, ...others] = chat.get().messages;
  assert.deepEqual(others, []);
  assert.deepEqual([opening.role, opening.text, opening.offer, opening.reminder, opening.canSkip],
    ['assistant', '10-minute walk', walkOffer, walk, false]);
});

test('a check-in reminder reads its dates in the timezone it was written for', async t => {
  const { chat } = setup(json(reply('How did {{date:2020-03-01}} go?')));
  t.after(chat.dispose);
  await chat.openReminder({ ...walk, kind: 'check_in' });
  assert.equal(texts(chat)[0], `How did ${new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'long', day: 'numeric',
    year: 'numeric' }).format(new Date('2020-03-01T12:00:00Z'))} go?`);
});

test('opening the same reminder again shows its question without another turn', async t => {
  const { chat, posts, advance } = setup(walkOpening(), json(reply('Want to add how it felt?')), walkOpening(), walkOpening());
  t.after(chat.dispose);
  await chat.openReminder(walk);
  assert.equal(await chat.openReminder(walk), true);
  assert.equal(posts.length, 1);
  assert.equal(texts(chat).length, 1);
  await chat.send({ message: 'Finished', choice: { offer_id: 'offer-2', choice_id: 'completed' } });
  assert.equal(await chat.openReminder(walk), true);
  assert.equal(posts.length, 3);
  advance(5 * 60_000);
  assert.equal(await chat.openReminder(walk), true);
  assert.deepEqual(posts.map(item => item.runId), ['run-1', 'run-1', 'run-1', 'run-2']);
  assert.deepEqual(texts(chat), ['10-minute walk']);
});

for (const [name, answer] of [
  ['no connection', () => new Error('offline')],
  ['a server that does not know reminders', () => json({ detail: [{ type: 'extra_forbidden' }] }, 422)],
  ['a server error', () => json({}, 500)],
  ['a turn the server could not finish', () => json(reply('I couldn’t finish that. Try again.', { failed: true }))],
]) test(`${name} leaves the reminder to the guided screen without a failed message`, async t => {
  const { chat, posts } = setup(json(reply('Log that as today’s mood?', { waiting: true, can_skip: true, offer: consent })),
    answer(), json(reply('Hi.')));
  t.after(chat.dispose);
  await chat.send({ message: 'I feel calm' });
  assert.equal(await chat.openReminder(walk), false);
  assert.equal(chat.get().busy, false);
  assert.deepEqual(texts(chat), ['I feel calm', 'Log that as today’s mood?']);
  // The server may have replaced that question, so its buttons go and the next words start a new run.
  assert.equal(chat.get().messages.at(-1).offer, null);
  assert.equal(chat.get().messages.at(-1).canSkip, false);
  assert.equal(await chat.retry(), undefined);
  await chat.send({ message: 'Hello' });
  assert.deepEqual(posts.map(item => [item.runId, item.sequence]), [['run-1', 1], ['run-1', 2], ['run-2', 1]]);
  assert.equal(posts[2].reminder, undefined);
});

test('a chat left after a failed reminder still archives when it goes quiet', async t => {
  const { chat, advance } = setup(json(reply('Hi.')), new Error('offline'));
  t.after(chat.dispose);
  await chat.send({ message: 'Hello' });
  advance(60_000);
  await chat.openReminder(walk);
  advance(4 * 60_000);
  assert.equal(chat.archiveIfIdle(), false);
  advance(60_000);
  assert.equal(chat.archiveIfIdle(), true);
  assert.deepEqual(texts(chat), []);
});

test('a reminder waits only a few seconds for the chat', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const chat = createWaveConversation({ newId: () => 'run', now: () => 0,
    post: (_run, _body, signal) => new Promise((_resolve, reject) => { signal.addEventListener('abort', () => reject(signal.reason)); }) });
  t.after(chat.dispose);
  const opened = chat.openReminder(walk);
  t.mock.timers.tick(5_999);
  assert.equal(chat.get().busy, true);
  t.mock.timers.tick(1);
  assert.equal(await opened, false);
  assert.deepEqual([chat.get().busy, texts(chat)], [false, []]);
});

test('a reminder never interrupts a reply, and leaving the workspace drops it', async t => {
  let release;
  const later = () => new Promise(resolve => { release = () => resolve(walkOpening()); });
  const { chat, posts } = setup(later, later);
  t.after(chat.dispose);
  const sent = chat.send({ message: 'Hello' });
  assert.equal(await chat.openReminder(walk), false);
  assert.equal(posts.length, 1);
  release();
  await sent;
  const opened = chat.openReminder(walk);
  chat.reset();
  release();
  assert.equal(await opened, false);
  assert.deepEqual(chat.get().messages, []);
});

test('an archived chat starts a new one for the reminder', async t => {
  const { chat, posts } = setup(json(reply('Hi.')), conflict({ code: 'wave_chat_archived' }), walkOpening());
  t.after(chat.dispose);
  await chat.send({ message: 'Hello' });
  assert.equal(await chat.openReminder(walk), true);
  assert.deepEqual(posts.map(item => item.runId), ['run-1', 'run-1', 'run-2']);
  assert.deepEqual(texts(chat), ['10-minute walk']);
});

const draft = { kind: 'note', title: 'Note', day: '2026-12-26', lines: [{ label: 'Note', value: 'We argued.' }] };
const confirm = { id: 'offer-2', kind: 'confirm', choices: [
  { id: 'save', label: 'Save', role: 'accept' }, { id: 'edit', label: 'Change it', role: 'option' },
  { id: 'discard', label: 'Don’t save', role: 'decline' }] };
const edit = { message: 'Change it', choice: { offer_id: 'offer-2', choice_id: 'edit' } };

test('a draft stays beside its question, and a failed save keeps it', async t => {
  const { chat } = setup(json(reply('Does this look right?', { waiting: true, offer: confirm, draft })),
    json(reply('I couldn’t finish that.', { waiting: true, offer: confirm, draft, failed: true })));
  t.after(chat.dispose);
  await chat.send({ message: 'Note that we argued.' });
  assert.deepEqual(chat.get().messages.at(-1).draft, draft);
  await chat.send({ message: 'Save', choice: { offer_id: 'offer-2', choice_id: 'save' } });
  assert.deepEqual(chat.get().messages.at(-1).draft, draft);
  assert.equal(chat.get().messages.at(-1).receipt, null);
});

test('changing a note puts its words in the message box, and leaving it takes them out', async t => {
  const rewrite = () => json(reply('Send the note as you’d like it to read.', { waiting: true, can_skip: true, compose: 'We argued.' }));
  const { chat } = setup(rewrite(), json(reply('Of course.')));
  t.after(chat.dispose);
  await chat.send(edit);
  assert.equal(chat.get().draft, 'We argued.');
  assert.equal(chat.get().messages.at(-1).writing, true);
  await chat.send({ message: 'Don’t save', cancel: true });
  assert.equal(chat.get().draft, '');
});

test('words someone has already typed are never replaced or cleared', async t => {
  const { chat } = setup(json(reply('Send the note as you’d like it to read.', { can_skip: true, waiting: true, compose: 'We argued.' })),
    json(reply('Of course.')));
  t.after(chat.dispose);
  chat.setDraft('Something new');
  await chat.send(edit);
  assert.equal(chat.get().draft, 'Something new');
  await chat.send({ message: 'Don’t save', cancel: true });
  assert.equal(chat.get().draft, 'Something new');
});


test('an opened mood guide replaces just its own short conversational transition', async t => {
  const { chat, posts } = setup(json(reply('Log that as today’s mood?', { waiting: true, offer: consent })),
    json(reply('Let’s check in. You can review what you shared before saving.', { destination: 'mood', action_id: 'mood-1' })));
  t.after(chat.dispose);
  await chat.send({ message: 'I don’t feel good today' });
  await chat.send({ message: 'Log mood', choice: { offer_id: 'offer-1', choice_id: 'log_mood' } });
  assert.equal(posts.at(-1).guided_mood, true);
  assert.equal(chat.get().messages.at(-1).destination, 'mood', 'The unopened destination stays available');
  const id = chat.startTool({ kind: 'mood', actionId: 'mood-1' });
  assert.deepEqual(texts(chat), ['I don’t feel good today', 'Log that as today’s mood?', 'Log mood', '']);
  chat.describeTool(id, { text: 'How do you feel today?', title: 'Mood check-in', day: null });
  assert.equal(texts(chat).at(-1), 'How do you feel today?');
});

test('mood handoff keeps meaningful explanations about another draft', async t => {
  const message = 'I’ve set your walk aside. Let’s check in.';
  const { chat } = setup(json(reply(message, { destination: 'mood', action_id: 'mood-1' })));
  t.after(chat.dispose);
  await chat.send({ message: 'Log my mood' });
  chat.startTool({ kind: 'mood', actionId: 'mood-1' });
  assert.deepEqual(texts(chat), ['Log my mood', message, '']);
});

test('a structured crisis reply keeps the plain message and human-help metadata', async t => {
  const support = { kind: 'urgent_self_harm', acknowledgment: 'I’m sorry you’re going through this.',
    question: 'Is there someone nearby who can stay with you right now?' };
  const message = 'I’m sorry you’re going through this. Call emergency services now. In the UAE call 998.';
  const { chat } = setup(json(reply(message, { support })));
  t.after(chat.dispose);
  await chat.send({ message: 'I want to kill myself.' });
  const latest = chat.get().messages.at(-1);
  assert.equal(latest.text, message);
  assert.deepEqual(latest.support, support);
  assert.equal(latest.destination, null);
  assert.equal(latest.offer, null);
});
