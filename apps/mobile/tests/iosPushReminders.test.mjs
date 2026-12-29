import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

const module = source => `data:text/javascript,${encodeURIComponent(source)}`;
const stubs = {
  'expo-crypto': module(`export const randomUUID = () => '00000000-0000-4000-8000-000000000001';`),
  'expo-file-system': module(`export const Paths = {}; export class File { create() {} write() {} };`),
  'expo-notifications': module(`
    export const IosAuthorizationStatus = { PROVISIONAL: 3, EPHEMERAL: 4 };
    export const SchedulableTriggerInputTypes = { TIME_INTERVAL: 'timeInterval' };
    export const state = { granted: true, scheduled: [] };
    export const getExpoPushTokenAsync = async () => ({ data: 'ExponentPushToken[fictional]' });
    export const getPermissionsAsync = async () => ({ granted: state.granted });
    export const requestPermissionsAsync = async () => { throw new Error('Never ask from a test'); };
    export const scheduleNotificationAsync = async request => { state.scheduled.push(request); };
    export const setNotificationHandler = handler => { state.handler = handler; };
    export const DEFAULT_ACTION_IDENTIFIER = 'default';
    export const addNotificationResponseReceivedListener = tapped => {
      state.tapped = tapped;
      return { remove() { state.tapped = undefined; } };
    };
    export const getLastNotificationResponse = () => state.last;
    export const clearLastNotificationResponse = () => { state.last = undefined; };
    export const addPushTokenListener = () => ({ remove() {} });
  `),
  'react-native': module(`export const AppState = { currentState: 'active', addEventListener: () => ({ remove() {} }) };`),
  '../actions/actionReadCache': module(`export const workspace = { version: 0 }; export const getActionResetVersion = () => workspace.version;`),
  '../actions/actionsApi': module(`
    export const device = { details: false };
    export const getPushDevice = async () => {
      if (!device.reachable) throw new Error('Offline');
      return { available: true, registered: true, details: device.details };
    };
    export const registerPushDevice = 0, unregisterPushDevice = 0;
  `),
  '../demo/workspaceSession.native': module(`export const rememberPushInstallation = () => {}; export const reminderDismissalScope = () => 'guest:fictional';`),
  './pushEnvironment.ios': module(`export const build = { supported: true, demo: false, details: false };
    export const demoPushShowsDetails = () => build.details;
    export const pushProjectId = () => build.demo ? 'demo-project' : undefined, supportsPushWorkspace = () => build.supported, supportsDemoPushWorkspace = () => build.demo;`),
};
registerHooks({ resolve(specifier, context, next) {
  if (stubs[specifier]) return next(stubs[specifier], context);
  if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
    const candidate = new URL(specifier + '.ts', context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });

const { state } = await import('expo-notifications');
const { AppState } = await import('react-native');
const { device } = await import(stubs['../actions/actionsApi']);
const { workspace } = await import(stubs['../actions/actionReadCache']);
const { build } = await import(stubs['./pushEnvironment.ios']);
const push = await import('../src/features/reminders/pushNative.ios.ts');

test('a regular iPhone push reminder is shown while Moodi is open', async () => {
  const data = { reminderId: '00000000-0000-5000-8000-000000000001' };
  for (const current of ['active', 'inactive', 'background']) {
    AppState.currentState = current;
    const shown = await state.handler.handleNotification({ request: { content: { data } } });
    assert.deepEqual(shown, { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false });
  }
});

test('a test reminder looks like the real ones: discreet unless details are on', async () => {
  const discreet = { title: 'Moodi', body: 'You have a reminder in Moodi.' };
  const detailed = { title: 'Time for your check-in', body: 'Take a moment to reflect on how your day has been.' };
  for (const [settings, content] of [
    [{ reachable: true, details: false }, discreet],
    [{ reachable: true, details: true }, detailed],
    [{ reachable: false, details: true }, discreet],
  ]) {
    Object.assign(device, settings);
    state.scheduled = [];
    assert.equal(await push.sendTestReminder(), true);
    assert.deepEqual(state.scheduled, [{ content, trigger: { type: 'timeInterval', seconds: 2 } }]);
  }
});

test('a test reminder is sent only when notifications are allowed', async () => {
  state.scheduled = [];
  state.granted = false;
  assert.equal(await push.sendTestReminder(), false);
  assert.deepEqual(state.scheduled, []);
});

test('an iPhone is discreet unless the backend says it shows details', async () => {
  const { readPushDevice } = await import('../src/features/reminders/reminderTypes.ts');
  const registered = { available: true, registered: true };
  assert.deepEqual(readPushDevice({ ...registered, details: true }), { ...registered, details: true });
  for (const details of [false, undefined, 'true']) {
    assert.deepEqual(readPushDevice({ ...registered, details }), { ...registered, details: false });
  }
  for (const value of [null, { available: true, details: true }]) assert.equal(readPushDevice(value), undefined);
});

const occurrence = '00000000-0000-5000-8000-000000000001';
const tap = (data = { reminderId: occurrence }, actionIdentifier = 'default') =>
  ({ actionIdentifier, notification: { request: { content: { data } } } });

test('a notification that launched Moodi opens its reminder once', () => {
  state.last = tap();
  const opened = [];
  push.subscribeToPushReminder(id => opened.push(id))();
  // Mounting again, as after a reload of the tabs, does not open it a second time.
  push.subscribeToPushReminder(id => opened.push(id))();
  assert.deepEqual(opened, [occurrence]);
});

test('a notification tapped while Moodi is running opens its reminder by id alone', () => {
  const opened = [];
  const unsubscribe = push.subscribeToPushReminder((...values) => opened.push(values));
  state.tapped(tap({ reminderId: occurrence, title: 'Someone else’s words', kind: 'activity' }));
  assert.deepEqual(opened, [[occurrence]]);
  unsubscribe();
  assert.equal(state.tapped, undefined);
});

test('dismissing, another button, a test or an unknown id opens nothing', () => {
  const opened = [];
  const unsubscribe = push.subscribeToPushReminder(id => opened.push(id));
  for (const response of [tap(undefined, 'dismissed'), tap({}), tap({ reminderId: '../actions' }), tap({ reminderId: 7 })]) state.tapped(response);
  assert.deepEqual(opened, []);
  unsubscribe();
});

test('a tap from before the workspace changed, or in a guest workspace, opens nothing', () => {
  const opened = [];
  const unsubscribe = push.subscribeToPushReminder(id => opened.push(id));
  workspace.version = 1;
  state.tapped(tap());
  unsubscribe();
  build.supported = false;
  state.last = tap();
  push.subscribeToPushReminder(id => opened.push(id))();
  assert.deepEqual(opened, []);
});

test('a fictional iPhone demo sends one real push via Expo, opens this card only and never schedules a local notification', async () => {
  build.supported = false;
  build.demo = true;
  state.granted = true;
  state.scheduled = [];
  state.last = undefined;
  const original = globalThis.fetch;
  const sends = [];
  globalThis.fetch = async (url, init) => {
    sends.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return new Response(JSON.stringify({ data: { status: 'ok', id: 'ticket' } }));
  };
  try {
    const received = [];
    const stop = push.subscribeToDemoPushReminder(id => received.push(id));
    const send = await push.prepareDemoPush();
    await send({ id: occurrence, kind: 'check_in' });
    await send({ id: occurrence, kind: 'check_in' });
    assert.equal(sends.length, 1);
    assert.equal(sends[0].url, 'https://exp.host/--/api/v2/push/send');
    assert.equal(sends[0].body.to, 'ExponentPushToken[fictional]');
    assert.deepEqual(sends[0].body.data, { reminderId: occurrence, demo: true });
    assert.equal(sends[0].headers.Authorization, undefined);
    assert.deepEqual(state.scheduled, []);
    state.tapped(tap({ reminderId: occurrence }));
    state.tapped(tap({ reminderId: occurrence, demo: true }));
    state.tapped(tap({ reminderId: occurrence, demo: true }));
    assert.deepEqual(received, [occurrence]);
    stop();
  } finally { globalThis.fetch = original; build.demo = false; }
});

test('demo cannot send outside the guest workspace or without notification permission', async () => {
  build.demo = false;
  await assert.rejects(push.prepareDemoPush(), /unavailable/);
  build.demo = true;
  state.granted = false;
  await assert.rejects(push.prepareDemoPush(), /Allow Moodi/);
  build.demo = false;
});

test('a guest’s choice about details is read when the notification is sent', async () => {
  build.demo = true;
  state.granted = true;
  const original = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (_url, init) => {
    const { title, body } = JSON.parse(init.body);
    sent.push({ title, body });
    return new Response(JSON.stringify({ data: { status: 'ok', id: 'ticket' } }));
  };
  try {
    const details = { title: 'Practice breathing', body: 'A little quiet before you turn in.' };
    const send = await push.prepareDemoPush();
    await send({ id: '00000000-0000-5000-8000-000000000002', kind: 'practice', details });
    build.details = true;
    await send({ id: '00000000-0000-5000-8000-000000000003', kind: 'practice', details });
    assert.deepEqual(sent, [{ title: 'Moodi', body: 'You have a reminder in Moodi.' }, details]);
  } finally { globalThis.fetch = original; build.demo = false; build.details = false; }
});

// What the server lists for a guest in Maya's week. See `test_maya_demo.py` in the backend.
const now = new Date('2027-01-07T10:30:01Z');
const day = { local_date: '2027-01-07', time_zone: 'UTC', expires_at: '2027-01-08T00:00:00Z' };
const mood = { ...day, id: 'mood', action_id: 'mood-action', published_at: now.toISOString(),
  text: 'You felt flat on Tuesday. A minute for {{date:2027-01-07}}.' };
const breathing = { ...day, id: 'practice', action_id: 'practice-action', title: null,
  text: 'Box breathing', context: 'A little quiet before you turn in.' };
const email = { ...day, id: 'todo', action_id: 'todo-action', title: 'Ask which deadline comes first',
  text: 'Ask which deadline comes first', context: 'One question could make the first step clearer.' };
const walk = { ...day, id: 'activity', action_id: 'activity-action', title: null,
  text: 'Walk so the panic attacks ease', context: 'You added this to your plan. Ready to take that step?' };
const session = { ...day, kind: 'session', id: 'session', text: 'Your next session is tomorrow.',
  context: 'Take a moment to review what you want to bring.' };
const listed = change => ({ feed: { enabled: true, reminders: [{ ...mood, id: 'old', local_date: '2027-01-06' }, mood] }, session,
  actions: [{ kind: 'todo', card: email }, { kind: 'practice', card: breathing }, { kind: 'activity', card: walk }], ...change });
const next = kind => ({ kind, action_id: kind === 'session' ? null : { check_in: 'mood-action' }[kind] ?? `${kind}-action`, at: now.toISOString() });
const kinds = ['check_in', 'practice', 'todo', 'activity', 'session'];
const { selectDemoPushReminder, demoPushMessage, acceptedDemoPush } = await import('../src/features/reminders/demoPushDomain.ts');
const { findReminder } = await import('../src/features/reminders/reminderHandoff.ts');
const copy = (kind, details, feed = listed()) => {
  const { title, body } = demoPushMessage('token', selectDemoPushReminder(feed, next(kind), now), details, now.getTime());
  return { title, body };
};

test('demo selects only the newly scheduled reminder, and its tap opens that one', () => {
  const ids = { check_in: 'mood', practice: 'practice', todo: 'todo', activity: 'activity', session: 'session' };
  for (const kind of kinds) {
    const card = selectDemoPushReminder(listed(), next(kind), now);
    assert.equal(card.id, ids[kind], 'Older cards are waiting too');
    const { data, expiration } = demoPushMessage('token', card, true, now.getTime());
    assert.deepEqual(data, { reminderId: ids[kind], demo: true }, 'The tap carries an id and nothing it says');
    assert.equal(expiration, Math.floor(now.getTime() / 1000) + 300);
    assert.equal(findReminder(listed(), data.reminderId, now).kind, kind);
  }
  assert.equal(selectDemoPushReminder(listed(), { ...next('activity'), action_id: 'todo-action' }, now), undefined);
  const over = new Date(day.expires_at);
  for (const kind of kinds) assert.equal(selectDemoPushReminder(listed(), next(kind), over), undefined, 'An expired reminder is not sent');
  assert.equal(acceptedDemoPush({ data: { status: 'error' } }), false);
  assert.equal(acceptedDemoPush({ data: { status: 'ok', id: 'ticket' } }), true);
});

test('a guest’s notification is as discreet as any other until details are on', () => {
  for (const kind of kinds) assert.deepEqual(copy(kind, false), { title: 'Moodi', body: 'You have a reminder in Moodi.' });
});

test('with details on, a guest’s notification says what the reminder is for and why', () => {
  assert.deepEqual(copy('practice', true), { title: 'Practice breathing', body: breathing.context });
  assert.deepEqual(copy('todo', true), { title: email.title, body: email.context });
  assert.deepEqual(copy('session', true), { title: session.text, body: session.context });
  const relaxing = listed({ actions: [{ kind: 'practice', card: { ...breathing, text: 'Progressive muscle relaxation' } }] });
  assert.equal(copy('practice', true, relaxing).title, 'Practice relaxation');
});

test('details never add words that a real notification keeps inside Moodi', () => {
  // How someone has been, and an action in their own words, stay in the app.
  assert.deepEqual(copy('check_in', true), { title: 'Time for your check-in', body: 'Take a moment to reflect on how your day has been.' });
  assert.deepEqual(copy('activity', true), { title: 'Time for your activity', body: walk.context });
  // Without a name or a reason there is nothing to add.
  for (const card of [{ ...email, title: null }, { ...email, context: null }, { ...email, context: '' }]) {
    assert.deepEqual(copy('todo', true, listed({ actions: [{ kind: 'todo', card }] })), { title: 'Moodi', body: 'You have a reminder in Moodi.' });
  }
});

test('a guest’s notification reads like Moodi, with no demo label', () => {
  for (const kind of kinds) for (const details of [false, true]) {
    assert.doesNotMatch(JSON.stringify(copy(kind, details)), /demo|fictional/i);
  }
});
