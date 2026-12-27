import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { guestCredential, scopedHeaders, workspaceOrigin, workspaceRequestUrl } from '../src/features/demo/nativeWorkspaceTransport.ts';

registerHooks({ resolve(specifier, context, next) {
  if (specifier === './workspaceSession' && context.parentURL?.includes('/demoCycle.ts?native')) {
    return next(new URL('./workspaceSession.native.ts?cycle', context.parentURL).href, context);
  }
  if (specifier === 'expo') return next('data:text/javascript,export async function reloadAppAsync() { globalThis.reloaded = true }', context);
  if (specifier === 'expo/fetch') return next('data:text/javascript,export const fetch = (...args) => globalThis.fetch(...args)', context);
  if (specifier === '../recordings/recordingStorage') return next('data:text/javascript,export function clearPrivateAudioCache() {}', context);
  if (specifier.startsWith('.') && context.parentURL && !/\.ts(?:\?|$)/.test(specifier)) {
    const candidate = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });

const root = 'https://moodi.example';
const id = '00000000-0000-0000-0000-000000000001';
const token = 'a'.repeat(43);
const cookie = `__Host-moodi-workspace=${token}; Path=/; Secure; HttpOnly; SameSite=Lax`;
process.env.EXPO_PUBLIC_PRIVATE_ACCESS = '1';
process.env.EXPO_PUBLIC_API_URL = root;

test('native request paths and credentials cannot cross the origin or account mode', () => {
  assert.equal(workspaceOrigin(root + '/'), root);
  assert.throws(() => workspaceOrigin('http://moodi.example'));
  assert.throws(() => workspaceOrigin(root + '/api'));
  assert.equal(workspaceRequestUrl(root, '/private-api/session', 'private'), root + '/private-api/session');
  for (const path of ['/api/actions', 'https://other.example/private-api/session', '/private-api/demo/data', '/private-api/%2f..%2fapi/actions']) {
    assert.throws(() => workspaceRequestUrl(root, path, 'private'));
  }
  assert.throws(() => workspaceRequestUrl(root, '/private-api/session', 'guest'));
  const g = guestCredential(id, cookie);
  assert.throws(() => guestCredential('../other-account', cookie));
  assert.throws(() => guestCredential(id, 'other=not-a-workspace'));
  const previous = { Authorization: 'old', Cookie: 'old', 'X-Moodi-Workspace': 'old' };
  const privateHeaders = scopedHeaders(root, previous, 'private-bearer');
  assert.equal(privateHeaders.get('Authorization'), 'Bearer private-bearer');
  assert.equal(privateHeaders.has('Cookie'), false);
  assert.equal(privateHeaders.has('X-Moodi-Workspace'), false);
  const guestHeaders = scopedHeaders(root, previous, g);
  assert.equal(guestHeaders.get('Cookie'), `__Host-moodi-workspace=${token}`);
  assert.equal(guestHeaders.get('X-Moodi-Workspace'), id);
  assert.equal(guestHeaders.has('Authorization'), false);
});

test('native guest session verifies the cookie and never sends a bearer token', async () => {
  const session = await import('../src/features/demo/workspaceSession.native.ts?guest');
  await assert.rejects(session.moodiFetch('/api/actions'), /workspace/);
  globalThis.fetch = async (url, init) => {
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    if (url === root + '/api/demo/session' && init.method === 'POST') {
      assert.equal(init.headers.get('Origin'), root);
      assert.equal(init.headers.has('Cookie'), false);
      return Response.json({ workspace_id: id }, { headers: { 'Set-Cookie': cookie } });
    }
    assert.equal(init.headers.get('Cookie'), `__Host-moodi-workspace=${token}`);
    assert.equal(init.headers.get('X-Moodi-Workspace'), id);
    assert.equal(init.headers.has('Authorization'), false);
    return new Response(null, { status: 204 });
  };
  await session.openWorkspaceSession();
  assert.equal(session.workspaceStorageKey('recordings'), `recordings.${id}`);
  assert.equal(session.consumeFreshGuest(), true, 'A verified new guest can paint Today before demo controls load');
  await session.openWorkspaceSession();
  assert.equal(session.consumeFreshGuest(), false, 'A resumed guest must not assume real time');
  let writes = 0;
  const stop = session.watchWorkspaceWrites(() => { writes += 1; });
  assert.equal((await session.moodiFetch('/api/actions')).status, 204);
  assert.equal(writes, 0);
  assert.equal((await session.moodiFetch('/api/demo/cycle/advance', { method: 'POST' })).status, 204);
  assert.equal(writes, 1);
  stop();
  await session.moodiFetch('/api/demo/cycle/simulate', { method: 'POST' });
  assert.equal(writes, 1);
  await assert.rejects(session.moodiFetch('/private-api/session'));
  globalThis.reloaded = false;
  let exited = 0;
  const stopExit = session.subscribeGuestExited(() => { exited += 1; });
  await session.leaveWorkspace();
  stopExit();
  assert.equal(exited, 1);
  assert.equal(globalThis.reloaded, false, 'Exit demo must not reload Expo');
  await assert.rejects(session.moodiFetch('/api/actions'));
});

test('native invitation sign-in validates server identity and does not enter guest or legacy storage', async () => {
  const session = await import('../src/features/demo/workspaceSession.native.ts?private');
  const account = { userId: id, accessToken: async () => 'mock-token', signOut: async () => {} };
  globalThis.fetch = async () => Response.json({ user_id: 'wrong' });
  await assert.rejects(session.startPrivateSession(account), /sign in/);
  globalThis.fetch = async () => new Response(null, { status: 403 });
  await assert.rejects(session.startPrivateSession(account), /invitation/);
  assert.equal(session.isPrivateSession(), false);
  globalThis.fetch = async (url, init) => {
    assert.equal(init.headers.get('Authorization'), 'Bearer mock-token');
    assert.equal(init.headers.has('Cookie'), false);
    assert.equal(init.headers.has('X-Moodi-Workspace'), false);
    return Response.json({ user_id: id });
  };
  await session.startPrivateSession(account);
  assert.equal(session.workspaceApiUrl(), root + '/private-api');
  assert.throws(() => session.workspaceStorageKey('recordings'));
  await assert.rejects(session.moodiFetch('/api/actions'));
  let writes = 0;
  const stop = session.watchWorkspaceWrites(() => { writes += 1; });
  assert.equal((await session.moodiFetch('/private-api/session')).status, 200);
  await session.moodiFetch('/private-api/session', { method: 'POST' });
  assert.equal(writes, 0, 'Private changes must not advance or refresh a demo clock');
  stop();
  await session.leaveWorkspace();
  await assert.rejects(session.moodiFetch('/private-api/session'));
});

test('native guest demo reads the current cycle, advances time and simulates the week through the scoped transport', async () => {
  const session = await import('../src/features/demo/workspaceSession.native.ts?cycle');
  const store = await import('../src/features/demo/demoCycle.ts?native');
  const { appClockOffset, setAppClockOffset } = await import('../src/features/demo/appClock.ts');
  const previous = process.env.EXPO_PUBLIC_NATIVE_DEMO_CONTROLS;
  const previousFetch = globalThis.fetch;
  const reminder = { kind: 'check_in', action_id: id, at: '2026-12-28T21:00:00Z' };
  const cycle = { stage: 'ready', offset_seconds: 0, recording_id: id,
    reminders_available: true, next_reminder: reminder, simulated_ids: [] };
  const calls = [];
  process.env.EXPO_PUBLIC_NATIVE_DEMO_CONTROLS = '1';
  globalThis.fetch = async (url, init) => {
    if (url === root + '/api/demo/session' && init.method === 'POST') {
      return Response.json({ workspace_id: id }, { headers: { 'Set-Cookie': cookie } });
    }
    assert.equal(init.headers.get('X-Moodi-Workspace'), id);
    assert.equal(init.headers.get('Cookie'), '__Host-moodi-workspace=' + token);
    if (url === root + '/api/demo/session') return new Response(null, { status: 204 });
    calls.push([String(url), init.method ?? 'GET']);
    if (url.endsWith('/advance')) {
      assert.deepEqual(JSON.parse(init.body), { expected: reminder.at });
      return Response.json({ state: { ...cycle, offset_seconds: 3600 }, delivered: true });
    }
    if (url.endsWith('/simulate')) return Response.json({ ...cycle, stage: 'week_done', offset_seconds: 7 * 86400, next_reminder: null, simulated_ids: [id] });
    return Response.json(cycle);
  };
  try {
    await session.openWorkspaceSession();
    assert.equal(store.hasDemoControls(), true);
    await store.loadDemoCycle();
    assert.equal(appClockOffset(), 0);
    assert.equal(await store.advanceDemo(reminder), true);
    assert.equal(appClockOffset(), 3600000);
    await store.simulateDemoWeek();
    assert.equal(appClockOffset(), 7 * 86400000);
    assert.deepEqual(calls, [
      [root + '/api/demo/cycle', 'GET'],
      [root + '/api/demo/cycle/advance', 'POST'],
      [root + '/api/demo/cycle/simulate', 'POST'],
    ]);
    delete process.env.EXPO_PUBLIC_NATIVE_DEMO_CONTROLS;
    await assert.rejects(store.simulateDemoWeek(), /unavailable/);
    assert.equal(calls.length, 3, 'A disabled native build cannot issue a simulated write');
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_NATIVE_DEMO_CONTROLS;
    else process.env.EXPO_PUBLIC_NATIVE_DEMO_CONTROLS = previous;
    globalThis.fetch = previousFetch;
    setAppClockOffset(0);
  }
});

test('Start over rotates the guest workspace without reloading the app or closing the account gate', async () => {
  const session = await import('../src/features/demo/workspaceSession.native.ts?restart');
  const nextId = '00000000-0000-0000-0000-000000000002';
  const nextToken = 'b'.repeat(43);
  const nextCookie = `__Host-moodi-workspace=${nextToken}; Path=/; Secure; HttpOnly; SameSite=Lax`;
  const oldFetch = globalThis.fetch;
  const oldReloaded = globalThis.reloaded;
  globalThis.reloaded = false;
  let finishOldPoll;
  let phase = 'initial';
  let remounts = 0, closes = 0;
  const stop = session.subscribeWorkspaceRestart(() => { remounts += 1; });
  const stopClose = session.subscribeWorkspaceClosing(() => { closes += 1; });
  globalThis.fetch = async (url, init) => {
    if (url === root + '/api/demo/session' && init.method === 'POST') {
      if (phase === 'initial') {
        assert.equal(init.headers.has('Cookie'), false);
        return Response.json({ workspace_id: id }, { headers: { 'Set-Cookie': cookie } });
      }
      assert.equal(init.headers.get('Cookie'), '__Host-moodi-workspace=' + nextToken);
      assert.equal(init.headers.has('Authorization'), false);
      return Response.json({ workspace_id: nextId }, { headers: { 'Set-Cookie': nextCookie } });
    }
    if (url === root + '/api/demo/data') {
      assert.equal(init.method, 'DELETE');
      assert.equal(init.headers.get('X-Moodi-Workspace'), id);
      phase = 'reset';
      return new Response(null, { status: 204, headers: { 'Set-Cookie': nextCookie } });
    }
    if (url === root + '/api/old-poll') return new Promise(resolve => { finishOldPoll = resolve; });
    assert.equal(init.headers.get('X-Moodi-Workspace'), phase === 'initial' ? id : nextId);
    assert.equal(init.headers.get('Cookie'), '__Host-moodi-workspace=' + (phase === 'initial' ? token : nextToken));
    return new Response(null, { status: 204 });
  };
  try {
    await session.openWorkspaceSession();
    const oldPoll = session.moodiFetch('/api/old-poll');
    const stale = assert.rejects(oldPoll, /workspace changed/);
    session.setStartingOver(true);
    await assert.rejects(session.moodiFetch('/api/actions'), /Restarting/);
    assert.equal((await session.moodiFetch('/api/demo/data', { method: 'DELETE' })).status, 204);
    // Old local recordings and notes still have their original storage scope during cleanup.
    assert.equal(session.workspaceStorageKey('recordings'), 'recordings.' + id);
    finishOldPoll(new Response(null, { status: 401, headers: { 'X-Moodi-Workspace-Changed': '1' } }));
    await stale;
    assert.equal(globalThis.reloaded, false);
    session.finishWorkspaceReset();
    assert.equal(remounts, 1);
    assert.equal(session.getWorkspaceRestartVersion(), 1);
    assert.equal(closes, 0);
    assert.equal(globalThis.reloaded, false);
    await session.openWorkspaceSession();
    assert.equal(session.workspaceStorageKey('recordings'), 'recordings.' + nextId);
    assert.equal((await session.moodiFetch('/api/actions')).status, 204);
    assert.equal(session.continuingDemo(), true);
  } finally {
    stop(); stopClose();
    globalThis.fetch = oldFetch;
    globalThis.reloaded = oldReloaded;
  }
});

test('Exit demo releases guest credentials, cancels pending reads and permits a fresh guest or invitation sign-in in the same app process', async () => {
  const session = await import('../src/features/demo/workspaceSession.native.ts?guest-exit');
  const nextId = '00000000-0000-0000-0000-000000000003';
  const nextToken = 'c'.repeat(43);
  const nextCookie = `__Host-moodi-workspace=${nextToken}; Path=/; Secure; HttpOnly; SameSite=Lax`;
  const oldFetch = globalThis.fetch, oldReloaded = globalThis.reloaded;
  globalThis.reloaded = false;
  let opened = 0, signal, respond, exits = 0;
  const stop = session.subscribeGuestExited(() => { exits += 1; });
  globalThis.fetch = async (url, init) => {
    if (url === root + '/api/demo/session' && init.method === 'POST') {
      assert.equal(init.headers.has('Cookie'), false, 'Exit discards the previous guest cookie');
      opened += 1;
      return Response.json({ workspace_id: opened === 1 ? id : nextId }, {
        headers: { 'Set-Cookie': opened === 1 ? cookie : nextCookie },
      });
    }
    if (url === root + '/api/old-read') {
      signal = init.signal;
      return new Promise(resolve => { respond = resolve; });
    }
    if (url === root + '/private-api/session') {
      assert.equal(init.headers.get('Authorization'), 'Bearer private-token');
      assert.equal(init.headers.has('Cookie'), false);
      return Response.json({ user_id: id });
    }
    assert.equal(init.headers.get('X-Moodi-Workspace'), opened === 1 ? id : nextId);
    return new Response(null, { status: 204 });
  };
  try {
    await session.openWorkspaceSession();
    const oldRead = session.moodiFetch('/api/old-read');
    const stale = assert.rejects(oldRead, /session ended/);
    await session.leaveWorkspace();
    assert.equal(signal.aborted, true);
    assert.equal(exits, 1);
    assert.equal(session.continuingDemo(), false);
    assert.equal(globalThis.reloaded, false);
    await session.openWorkspaceSession();
    assert.equal(session.reminderDismissalScope(), 'guest:' + nextId);
    respond(new Response(null, { status: 204 }));
    await stale;
    await session.leaveWorkspace();
    assert.equal(exits, 2);
    await session.startPrivateSession({ userId: id, accessToken: async () => 'private-token', signOut: async () => {} });
    assert.equal(session.isPrivateSession(), true);
    assert.equal(globalThis.reloaded, false);
    await assert.rejects(session.moodiFetch('/api/actions'));
  } finally {
    stop();
    globalThis.fetch = oldFetch;
    globalThis.reloaded = oldReloaded;
  }
});
