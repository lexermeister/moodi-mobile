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
