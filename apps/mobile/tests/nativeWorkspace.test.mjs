import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { guestCredential, scopedHeaders, workspaceOrigin, workspaceRequestUrl } from '../src/features/demo/nativeWorkspaceTransport.ts';

registerHooks({ resolve(specifier, context, next) {
  if (specifier === 'expo') return next('data:text/javascript,export async function reloadAppAsync() { globalThis.reloaded = true }', context);
  if (specifier === 'expo/fetch') return next('data:text/javascript,export const fetch = (...args) => globalThis.fetch(...args)', context);
  if (specifier === '../recordings/recordingStorage') return next('data:text/javascript,export function clearPrivateAudioCache() {}', context);
  if (specifier.startsWith('.') && context.parentURL) {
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
  await session.leaveWorkspace();
  assert.equal(globalThis.reloaded, true);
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
