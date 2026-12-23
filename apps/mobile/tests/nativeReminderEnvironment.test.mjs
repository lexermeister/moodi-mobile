import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

const fileSystem = `data:text/javascript,${encodeURIComponent(`
  const files = new Map();
  export const Paths = { document: 'file:///documents' };
  export class File {
    constructor(base, name) { this.uri = base + '/' + name; }
    get exists() { return files.has(this.uri); }
    create() { files.set(this.uri, ''); }
    async text() { return files.get(this.uri); }
    async write(value) { files.set(this.uri, value); }
    async move(destination) {
      files.set(destination.uri, files.get(this.uri));
      this.delete();
      this.uri = destination.uri;
    }
    delete() { files.delete(this.uri); }
  }
`)}`;
const reactNative = `data:text/javascript,${encodeURIComponent(`
  const listeners = new Set();
  export const AppState = {
    currentState: 'background',
    addEventListener(event, listener) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
    change(state) {
      this.currentState = state;
      for (const listener of listeners) listener(state);
    }
  };
`)}`;

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'expo-file-system') return next(fileSystem, context);
  if (specifier === 'react-native') return next(reactNative, context);
  if (specifier.startsWith('.') && context.parentURL) {
    const candidate = new URL(specifier + '.ts', context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });

const { AppState } = await import('react-native');
const { File, Paths } = await import('expo-file-system');
const environment = await import('../src/features/reminders/reminderEnvironment.ts');

test('native dismissal history survives reload and concurrent writes, and expires', async () => {
  const scope = 'standalone:http://localhost:8000';
  const first = await environment.reminderKey(scope, '00000000-0000-5000-8000-000000000001');
  const second = await environment.reminderKey(scope, '00000000-0000-5000-8000-000000000002');
  const otherBackend = await environment.reminderKey('standalone:http://other:8000', '00000000-0000-5000-8000-000000000001');
  assert.notEqual(first, otherBackend);
  const expiry = Date.now() + 60_000;
  environment.saveReminderDismissal(first, expiry);
  environment.saveReminderDismissal(second, expiry);
  environment.saveReminderDismissal(otherBackend, Date.now() - 1);
  assert.deepEqual(await environment.loadReminderDismissals(), { [first]: expiry, [second]: expiry });
  const reloaded = await import('../src/features/reminders/reminderEnvironment.ts?reload');
  assert.deepEqual(await reloaded.loadReminderDismissals(), { [first]: expiry, [second]: expiry });
  const storage = new File(Paths.document, 'reminder-dismissals.json');
  await storage.write('corrupt JSON');
  assert.deepEqual(await reloaded.loadReminderDismissals(), {});
});

test('native reminders refresh only in the foreground and unsubscribe on cleanup', () => {
  const events = [];
  const unsubscribe = environment.watchReminderForeground(() => events.push('resume'), () => events.push('pause'));
  assert.deepEqual(events, []);
  AppState.change('active');
  AppState.change('inactive');
  AppState.change('background');
  AppState.change('active');
  unsubscribe();
  AppState.change('background');
  assert.deepEqual(events, ['resume', 'pause', 'pause', 'resume']);
  AppState.change('active');
  const stop = environment.watchReminderForeground(() => events.push('resume'), () => events.push('pause'));
  assert.equal(events.at(-1), 'resume');
  stop();
});
