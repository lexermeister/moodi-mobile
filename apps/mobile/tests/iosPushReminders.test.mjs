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
    export const getPermissionsAsync = async () => ({ granted: state.granted });
    export const requestPermissionsAsync = async () => { throw new Error('Never ask from a test'); };
    export const scheduleNotificationAsync = async request => { state.scheduled.push(request); };
    export const setNotificationHandler = handler => { state.handler = handler; };
  `),
  'react-native': module(`export const AppState = { currentState: 'active' };`),
  '../actions/actionReadCache': module(`export const getActionResetVersion = () => 0;`),
  '../actions/actionsApi': module(`
    export const device = { details: false };
    export const getPushDevice = async () => {
      if (!device.reachable) throw new Error('Offline');
      return { available: true, registered: true, details: device.details };
    };
    export const registerPushDevice = 0, unregisterPushDevice = 0;
  `),
  '../demo/workspaceSession.native': module(`export const rememberPushInstallation = () => {};`),
  './pushEnvironment.ios': module(`export const pushProjectId = 0, supportsPushWorkspace = 0;`),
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
const push = await import('../src/features/reminders/pushNative.ios.ts');

test('an iPhone reminder is shown while Moodi is open, because there is no card', async () => {
  const data = { reminderId: '00000000-0000-5000-8000-000000000001' };
  for (const current of ['active', 'inactive', 'background']) {
    AppState.currentState = current;
    const shown = await state.handler.handleNotification({ request: { content: { data } } });
    assert.deepEqual(shown, { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false });
  }
});

test('the in-app card is never drawn on iPhone', async () => {
  const { InAppReminderBanner } = await import('../src/features/reminders/InAppReminderBanner.ios.ts');
  assert.equal(InAppReminderBanner({ top: 0 }), null);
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
