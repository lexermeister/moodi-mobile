import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('.') && context.parentURL) {
    for (const suffix of ['.web.ts', '.ts']) {
      const candidate = new URL(specifier + suffix, context.parentURL);
      if (existsSync(candidate)) return next(candidate.href, context);
    }
  }
  return next(specifier, context);
} });

globalThis.document = {};
process.env.EXPO_PUBLIC_PRIVATE_ACCESS = '1';
const session = await import('../src/features/demo/workspaceSession.ts');
const owner = '00000000-0000-0000-0000-000000000001';
const account = { userId: owner, accessToken: async () => 'A', signOut: async () => {} };

test('dual entry never falls through to the legacy shared backend before choosing', async () => {
  assert.equal(session.workspacesEnabled(), true);
  await assert.rejects(session.moodiFetch('/api/actions'), /workspace/);
});

test('a private session only opens after the backend confirms the same identity', async () => {
  globalThis.fetch = async () => Response.json({ user_id: 'somebody-else' });
  await assert.rejects(session.startPrivateSession(account), /sign in/i);
  assert.equal(session.isPrivateSession(), false);
  globalThis.fetch = async () => new Response(null, { status: 403 });
  await assert.rejects(session.startPrivateSession(account), /invitation/i);
  assert.equal(session.isPrivateSession(), false);
});

test('signed-in web uses account API for notes, dates, audio and history without browser storage', async () => {
  const values = new Map();
  const recording = { id: 'one', backendRecordingId: 'one', fileName: 'one.wav',
    durationMs: 400, sizeBytes: 5, createdAt: '2026-12-01T14:00:00Z', processingStatus: 'local' };
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (path, options) => {
    assert.equal(options.headers.get('authorization'), 'Bearer A');
    assert.equal(options.headers.has('x-moodi-workspace'), false);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    if (path === '/private-api/session') return Response.json({ user_id: owner });
    if (path === '/private-api/library') return Response.json([recording]);
    if (path === '/private-api/recordings/one/audio') return new Response('audio');
    assert.ok(['/private-api/note', '/private-api/schedule'].includes(path));
    if (options.method === 'PUT') {
      values.set(path, JSON.parse(options.body));
      return new Response(null, { status: 204 });
    }
    return Response.json(values.get(path) ?? null);
  };
  await session.startPrivateSession(account);
  assert.equal(session.workspaceApiUrl(), '/private-api');
  assert.equal(session.isPrivateSession(), true);
  await assert.rejects(session.moodiFetch('/api/actions'));
  await assert.rejects(session.moodiFetch('https://different.example/private-api/actions'));
  await assert.rejects(session.moodiFetch('/private-api/demo/data', { method: 'DELETE' }));
  const notes = await import('../src/features/journey/preSessionNoteStorage.web.ts');
  const dates = await import('../src/features/journey/upcomingSessionStorage.web.ts');
  const library = await import('../src/features/recordings/recordingStorage.web.ts');
  assert.equal(await dates.loadUpcomingSession(), null);
  const schedule = { date: '2031-01-30', time: '13:30' };
  await dates.saveUpcomingSession(schedule);
  assert.deepEqual(await dates.loadUpcomingSession(), schedule);
  await notes.savePreSessionNote('one', 'fictional note');
  assert.equal(await notes.loadPreSessionNote('one'), 'fictional note');
  assert.equal(await notes.loadPreSessionNote('two'), '');
  const [saved] = await library.loadRecordings();
  assert.deepEqual(saved, recording);
  const uri = await library.getRecordingUri(saved);
  assert.ok(uri.startsWith('blob:'));
  URL.revokeObjectURL(uri);
  await assert.rejects(library.persistDemoRecording('low-mood'), /demo/i);
  globalThis.fetch = realFetch;
});

test('guest session uses only the established cookie and workspace header, never Supabase', async () => {
  const guest = await import('../src/features/demo/workspaceSession.ts?guest');
  globalThis.localStorage = { getItem: () => 'old', setItem() {} };
  globalThis.fetch = async (path, options) => {
    if (path === '/api/demo/session' && options.method === 'POST') {
      return Response.json({ workspace_id: 'guest-one' });
    }
    assert.ok(['/api/demo/session', '/api/actions'].includes(path));
    const headers = new Headers(options.headers);
    assert.equal(headers.get('X-Moodi-Workspace'), 'guest-one');
    assert.equal(headers.has('authorization'), false);
    return new Response(null, { status: 204 });
  };
  assert.equal(await guest.openWorkspaceSession(), true);
  assert.equal(guest.workspaceApiUrl(), '/api');
  assert.equal((await guest.moodiFetch('/api/actions')).status, 204);
  assert.equal(guest.workspaceStorageKey('moodi.recordings'), 'moodi.recordings.guest-one');
});

test('starting over ends on Home, even when another request hears about the change first', async () => {
  const entry = await import('../src/features/demo/workspaceSession.ts?reset');
  const saved = new Map();
  const visits = [];
  globalThis.localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key) };
  globalThis.window = { location: { reload: () => visits.push('reload'), replace: path => visits.push(path) } };
  globalThis.fetch = async (path, options) => path === '/api/demo/session'
    ? options?.method === 'POST' ? Response.json({ workspace_id: 'before' }) : new Response(null, { status: 204 })
    : new Response(null, { status: 409, headers: { 'X-Moodi-Workspace-Changed': '1' } });
  await entry.openWorkspaceSession();

  entry.setStartingOver(true);
  await assert.rejects(entry.moodiFetch('/api/demo/cycle'), /workspace changed/);
  assert.deepEqual(visits, []);
  entry.finishWorkspaceReset();
  assert.deepEqual(visits, ['/moodi']);

  // If it could not start over, the next change reopens the page as before.
  entry.setStartingOver(false);
  await assert.rejects(entry.moodiFetch('/api/demo/cycle'), /workspace changed/);
  assert.deepEqual(visits, ['/moodi', 'reload']);
});

test('denied tab storage never blocks the welcome screen or sign-out', async () => {
  const entry = await import('../src/features/demo/workspaceSession.ts?blocked');
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true, get() { throw new Error('blocked'); },
  });
  let navigation;
  globalThis.window = { location: { replace: path => { navigation = path; } } };
  assert.equal(entry.continuingDemo(), false);
  await entry.leaveWorkspace();
  assert.equal(navigation, '/moodi');
});
