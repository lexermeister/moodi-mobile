import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { afterEach, test } from 'node:test';

// Node does not resolve Metro's extensionless TypeScript imports by itself.
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('.') && context.parentURL) {
    const candidate = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });

const { appNow, appClockOffset, setAppClockOffset, subscribeToAppClock } = await import('../src/features/demo/appClock.ts');
const { demoControlsAllowed, demoStep, isDemoCycle } = await import('../src/features/demo/demoSteps.ts');
const { withAskedReminder } = await import('../src/features/actions/actionSchedule.ts');
const { recentMoodDays } = await import('../src/features/shell/recentMood.ts');
const hour = 3_600_000;
const reminder = { kind: 'check_in', action_id: 'a1', at: '2026-12-28T02:00:00Z' };
const cycle = change => ({ stage: 'ready', offset_seconds: 0, recording_id: 'r1', reminders_available: true,
  next_reminder: reminder, simulated_ids: [], ...change });
const ready = step => Object.fromEntries(step.actions.map(action => [action.id, action.ready]));

afterEach(() => setAppClockOffset(0));

test('the app follows real time until a demo moves it, and tells whoever shows a date', () => {
  assert.ok(Math.abs(appNow() - Date.now()) < 1000);
  let heard = 0;
  const stop = subscribeToAppClock(() => { heard += 1; });
  setAppClockOffset(26 * hour);
  setAppClockOffset(26 * hour);
  assert.equal(heard, 1, 'The same time is not news');
  assert.ok(Math.abs(appNow() - Date.now() - 26 * hour) < 1000);
  stop();
  setAppClockOffset(0);
  assert.equal(heard, 1);
  assert.equal(appClockOffset(), 0);
});

test('Home’s seven days end on the demo’s day', () => {
  const last = () => recentMoodDays([]).at(-1);
  const real = JSON.stringify(last());
  setAppClockOffset(7 * 24 * hour);
  assert.notEqual(JSON.stringify(last()), real);
});

test('time can only move after the plan is reviewed and with no check-in open', () => {
  assert.deepEqual(ready(demoStep(cycle({ stage: 'no_session' }))), { load: true });
  assert.deepEqual(ready(demoStep(cycle({ stage: 'review_plan' }))), { advance: false, simulate: false });
  assert.deepEqual(ready(demoStep(cycle())), { advance: true, simulate: true });
  assert.deepEqual(ready(demoStep(cycle(), { checkInOpen: true })), { advance: false, simulate: false });
  assert.deepEqual(ready(demoStep(cycle({ stage: 'week_done' }))), { prepare: true });
  assert.match(demoStep(cycle({ stage: 'week_done' })).text, /simulated.*logged yourself is kept/);
  assert.deepEqual(demoStep(cycle({ stage: 'own_recording' })).actions, [], 'A real recording has no demo controls');
  for (const stage of ['no_session', 'ready', 'week_done']) {
    const step = demoStep(cycle({ stage }), { ownRecording: true });
    assert.deepEqual(step.actions, [], 'Nor has one the server doesn’t have yet');
    assert.match(step.text, /time stays real/);
  }
});

test('the week can still be simulated when no reminder is coming', () => {
  const none = demoStep(cycle({ next_reminder: null }));
  assert.deepEqual(ready(none), { advance: false, simulate: true });
  assert.match(none.text, /None of Maya’s actions/);
  assert.match(demoStep(cycle({ next_reminder: null, reminders_available: false })).text, /turned off/);
});

test('says that the summary is being written, and names the next reminder', () => {
  assert.match(demoStep(cycle({ stage: 'review_plan' }), { summarizing: true }).text, /writing the summary/);
  assert.match(demoStep(cycle()).text, /^Next: Mood check-in, /);
  assert.match(demoStep(cycle({ next_reminder: { ...reminder, kind: 'practice' } })).text, /^Next: Breathing, /);
});

test('ignores an answer it cannot read, so the controls stay hidden', () => {
  assert.equal(isDemoCycle(cycle()), true);
  assert.equal(isDemoCycle(cycle({ next_reminder: null })), true);
  for (const value of [null, undefined, {}, cycle({ stage: 'other' }), cycle({ offset_seconds: '1' }),
    cycle({ simulated_ids: null }), cycle({ next_reminder: { kind: 'push', at: 'x' } })]) assert.equal(isDemoCycle(value), false);
});

test('Maya’s reminder starts on only for an action with an agreed day and time', () => {
  const schedule = { date: '2026-12-28', time: '21:00', alert: null };
  assert.equal(withAskedReminder(schedule, true).alert, 'at');
  assert.equal(withAskedReminder(schedule).alert, null, 'Everywhere else the reminder stays off');
  assert.equal(withAskedReminder({ ...schedule, time: null }, true).alert, null);
  assert.equal(schedule.alert, null);
});

test('a guest’s controls keep the newest state, and only saved changes are announced', async () => {
  const { document: hadDocument, fetch: realFetch } = globalThis;
  globalThis.document = {};
  globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
  process.env.EXPO_PUBLIC_WORKSPACES = '1';
  const answers = [];
  const asked = [];
  globalThis.fetch = (url, init) => {
    asked.push([init?.method ?? 'GET', String(url)]);
    return new Promise(resolve => answers.push((body, status = 200) =>
      resolve(new Response(status === 204 ? null : JSON.stringify(body), { status }))));
  };
  const settle = () => new Promise(resolve => setTimeout(resolve, 5));
  try {
    const session = await import('../src/features/demo/workspaceSession.ts');
    const store = await import('../src/features/demo/demoCycle.ts');
    const opened = session.openWorkspaceSession();
    await settle();
    answers.shift()({ workspace_id: 'guest-one' });
    await settle();
    answers.shift()(null, 204);
    await opened;
    let writes = 0;
    session.watchWorkspaceWrites(() => { writes += 1; });

    // A read that started before the control must not undo it.
    const slowRead = store.loadDemoCycle();
    await settle();
    const advancing = store.advanceDemo(reminder);
    await settle();
    const [answerRead, answerAdvance] = answers.splice(0);
    answerAdvance({ state: cycle({ offset_seconds: 90_000 }), delivered: true });
    assert.equal(await advancing, true);
    answerRead(cycle());
    await slowRead;
    assert.equal(appClockOffset(), 90_000_000);
    assert.equal(writes, 1, 'Reading is not a change');

    // A refused control says why and changes nothing.
    const refused = assert.rejects(store.simulateDemoWeek(), /Finish or discard/);
    await settle();
    answers.shift()({ detail: 'Finish or discard the open check-in first.' }, 409);
    await refused;
    assert.equal(appClockOffset(), 90_000_000);
    assert.equal(writes, 1);
    assert.deepEqual(asked.at(-2), ['POST', '/api/demo/cycle/simulate']);

    // The state is read again after that. A server without the controls puts the app back on real time.
    await settle();
    answers.shift()({ detail: 'Not Found' }, 404);
    await settle();
    assert.equal(appClockOffset(), 0);
  } finally {
    delete process.env.EXPO_PUBLIC_WORKSPACES;
    globalThis.fetch = realFetch;
    if (hadDocument === undefined) delete globalThis.document;
  }
});

test('native controls are explicitly opt-in and cannot run in private or standalone mode', () => {
  for (const browser of [true, false]) {
    for (const nativeEnabled of [true, false]) {
      for (const workspaces of [true, false]) {
        for (const privateSession of [true, false]) {
          const expected = workspaces && !privateSession && (browser || nativeEnabled);
          assert.equal(demoControlsAllowed({ browser, nativeEnabled, workspaces, privateSession }), expected);
        }
      }
    }
  }
});
