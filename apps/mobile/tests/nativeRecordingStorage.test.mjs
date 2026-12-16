import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

const fileSystem = `data:text/javascript,${encodeURIComponent(`
  const files = new Map();
  const directories = new Set();
  export const Paths = { document: 'file:///documents' };
  export const FileMode = { ReadOnly: 'read-only' };
  export class Directory {
    constructor(base, name) { this.uri = base + '/' + name; }
    get exists() { return directories.has(this.uri); }
    create() { directories.add(this.uri); }
    delete() {
      for (const uri of files.keys()) if (uri.startsWith(this.uri + '/')) files.delete(uri);
      directories.delete(this.uri);
    }
  }
  export class File {
    constructor(base, name) { this.uri = name ? base.uri + '/' + name : base; }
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
