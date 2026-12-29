import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const module = source => `data:text/javascript,${encodeURIComponent(source)}`;
const stubs = {
  expo: module(`export const native = { installed: true }; export const requireOptionalNativeModule = () => native.installed ? {} : null;`),
  'expo-constants': module(`export default { expoConfig: { extra: { eas: { projectId: 'fictional' } } } };`),
  '../demo/workspaceSession.native': module(`export const session = { guest: undefined, account: undefined };
    export const isPrivateSession = () => Boolean(session.account), workspacesEnabled = () => true;
    export const continuingDemo = () => Boolean(session.guest);
    export const reminderDismissalScope = () => session.account ? 'private:' + session.account : session.guest ? 'guest:' + session.guest : 'standalone:local';`),
};
registerHooks({ resolve: (specifier, context, next) => next(stubs[specifier] ?? specifier, context) });

process.env.EXPO_PUBLIC_NATIVE_DEMO_CONTROLS = '1';
const { native } = await import('expo');
const { session } = await import(stubs['../demo/workspaceSession.native']);
const push = await import('../src/features/reminders/pushEnvironment.ios.ts');

test('a guest can turn details on, for that workspace only', () => {
  Object.assign(session, { guest: 'one', account: undefined });
  assert.equal(push.demoPushShowsDetails(), false, 'Discreet until the person chooses');
  push.setDemoPushDetails(true);
  assert.equal(push.demoPushShowsDetails(), true);

  // Start over, leaving, and signing in all begin without it.
  for (const other of [{ guest: 'two' }, { guest: undefined }, { guest: undefined, account: 'someone' }]) {
    Object.assign(session, { account: undefined }, other);
    assert.equal(push.demoPushShowsDetails(), false);
  }
  Object.assign(session, { guest: 'one', account: undefined });
  push.setDemoPushDetails(false);
  assert.equal(push.demoPushShowsDetails(), false);
});

test('only a guest’s own setting can be changed here', () => {
  Object.assign(session, { guest: undefined, account: 'someone' });
  push.setDemoPushDetails(true);
  assert.equal(push.demoPushShowsDetails(), false);
  assert.equal(push.demoPushAvailable(), false);
});

test('the guest setting needs a build with notifications, and never registers for scheduled ones', async () => {
  Object.assign(session, { guest: 'one', account: undefined });
  assert.equal(push.demoPushAvailable(), true);
  assert.equal(push.pushAvailableInBuild(), false);
  assert.equal(await push.loadNativePush(), undefined);
  native.installed = false;
  assert.equal(push.demoPushAvailable(), false);
  native.installed = true;
  delete process.env.EXPO_PUBLIC_NATIVE_DEMO_CONTROLS;
  assert.equal(push.demoPushAvailable(), false);
});
