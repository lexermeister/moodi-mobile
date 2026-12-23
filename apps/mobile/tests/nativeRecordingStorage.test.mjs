import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

const fileSystem = `data:text/javascript,${encodeURIComponent(`
  const files = new Map();
  const directories = new Set();
  export const Paths = { document: 'file:///documents', cache: 'file:///cache' };
  export const FileMode = { ReadOnly: 'read-only' };
  export class Directory {
    constructor(base, ...names) { this.uri = (typeof base === 'string' ? base : base.uri) + '/' + names.join('/'); }
    get exists() { return directories.has(this.uri); }
    create() { directories.add(this.uri); }
    delete() {
      for (const uri of files.keys()) if (uri.startsWith(this.uri + '/')) files.delete(uri);
      directories.delete(this.uri);
    }
  }
  export class File {
    constructor(base, name) { this.uri = name ? (typeof base === 'string' ? base : base.uri) + '/' + name : base; }
    get exists() { return files.has(this.uri); }
    get size() { return files.get(this.uri)?.length ?? 0; }
    get extension() { return this.uri.slice(this.uri.lastIndexOf('.')); }
    create() { files.set(this.uri, ''); }
    async text() { return files.get(this.uri); }
    async write(value) { files.set(this.uri, value); }
    async copy(destination) { files.set(destination.uri, files.get(this.uri)); }
    async move(destination) { await this.copy(destination); this.delete(); this.uri = destination.uri; }
    delete() { files.delete(this.uri); }
    open() { return { readBytesSync: () => files.get(this.uri), close() {} }; }
  }
`)}`;

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'expo-file-system') return next(fileSystem, context);
  if (specifier === 'expo') return next('data:text/javascript,export async function reloadAppAsync() {}', context);
  if (specifier === 'expo/fetch') return next('data:text/javascript,export const fetch = (...args) => globalThis.fetch(...args)', context);
  if (specifier.startsWith('.') && context.parentURL) {
    const candidate = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });

const { File } = await import('expo-file-system');
globalThis.__DEV__ = false;
const storage = await import('../src/features/recordings/recordingStorage.ts');

test('native demo sessions survive reloads and concurrent writes without affecting audio recordings', async () => {
  const source = new File('file:///captures/recorded.m4a');
  await source.write(Uint8Array.of(0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70));
  const [first, audio, second] = await Promise.all([
    storage.persistDemoRecording('low-mood'),
    storage.persistFinalizedRecording({ sourceUri: source.uri, createdAt: new Date(), durationMs: 1000 }),
    storage.persistDemoRecording('social-anxiety'),
  ]);
  assert.deepEqual(new Set((await storage.loadRecordings()).map(item => item.id)), new Set([first.id, audio.id, second.id]));
  assert.equal(new File(storage.getRecordingUri(first)).exists, false);
  assert.equal(new File(storage.getRecordingUri(audio)).exists, true);

  const updated = await storage.updatePersistedRecording({ ...first, transcript: 'A fictional transcript' });
  assert.equal((await storage.loadRecordings()).find(item => item.id === first.id)?.transcript, updated.transcript);
  await storage.deletePersistedRecording(first);
  assert.deepEqual(new Set((await storage.loadRecordings()).map(item => item.id)), new Set([audio.id, second.id]));
  await storage.clearPersistedRecordings();
  assert.deepEqual(await storage.loadRecordings(), []);
});

test('native signed-in library uses server history, not the existing local recordings', async () => {
  const legacy = await storage.persistDemoRecording('low-mood');
  process.env.EXPO_PUBLIC_PRIVATE_ACCESS = '1';
  process.env.EXPO_PUBLIC_API_URL = 'https://moodi.example';
  const session = await import('../src/features/demo/workspaceSession.native.ts');
  const owner = '00000000-0000-0000-0000-000000000001';
  const id = '00000000-0000-0000-0000-000000000002';
  const recording = { id, backendRecordingId: id, fileName: id + '.wav', durationMs: 400, sizeBytes: 5,
    createdAt: '2026-12-01T14:00:00Z', processingStatus: 'local' };
  const account = { userId: owner, accessToken: async () => 'fixture', signOut: async () => {} };
  const requests = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer fixture');
    assert.equal(options.headers.has('Cookie'), false);
    requests.push(url);
    if (url.endsWith('/private-api/session')) return Response.json({ user_id: owner });
    if (url.endsWith('/private-api/library')) return Response.json([recording]);
    if (url.endsWith('/audio')) return new Response('audio');
    if (url.endsWith('/note')) return Response.json({ key: 'fixture', note: 'fictional' });
    if (url.endsWith('/schedule')) return Response.json({ date: '2031-01-30', time: '13:30' });
    throw new Error('Unexpected request: ' + url);
  };
  await session.startPrivateSession(account);
  assert.deepEqual(await storage.loadRecordings(), [recording]);
  const uri = await storage.getRecordingUri(recording);
  assert.ok(uri.includes(owner));
  assert.equal(new File(uri).exists, true);
  await assert.rejects(async () => storage.persistDemoRecording('low-mood'), /demo/i);
  await assert.rejects(async () => storage.clearPersistedRecordings(), /private history/i);
  await assert.rejects(storage.getRecordingUri({ fileName: legacy.fileName }), /unavailable/i);
  const notes = await import('../src/features/journey/preSessionNoteStorage.ts');
  const schedule = await import('../src/features/journey/upcomingSessionStorage.ts');
  assert.equal(await notes.loadPreSessionNote('fixture'), 'fictional');
  assert.deepEqual(await schedule.loadUpcomingSession(), { date: '2031-01-30', time: '13:30' });
  await session.leaveWorkspace();
  assert.equal(new File(uri).exists, false);
  assert.ok(requests.every(url => new URL(url).pathname.startsWith('/private-api/')));
});
