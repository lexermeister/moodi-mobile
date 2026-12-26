import assert from 'node:assert/strict';
import test from 'node:test';
import { deleteRecordingRequest } from '../src/features/recordings/deleteRecordingApi.ts';

test('a session is deleted on the server by its own ID', async () => {
  const calls = [];
  await deleteRecordingRequest('/api', 'a b', async (url, init) => {
    calls.push([url, init.method]);
    return new Response(null, { status: 204 });
  });
  assert.deepEqual(calls, [['/api/recordings/a%20b', 'DELETE']]);
});

test('a session the server no longer has can still be deleted here', async () => {
  await deleteRecordingRequest('/api', 'gone', async () => Response.json({ detail: 'Recording not found.' }, { status: 404 }));
});

test('another 404, such as from an offline tunnel or an older server, deletes nothing', async () => {
  for (const body of ['<html>Tunnel offline</html>', '{"detail":"Not Found"}', 'null', '']) {
    await assert.rejects(deleteRecordingRequest('/api', 'one', async () => new Response(body, { status: 404 })),
      /Nothing was deleted/);
  }
});

test('nothing counts as deleted when the server did not do it', async () => {
  await assert.rejects(deleteRecordingRequest('/api', 'one', async () => { throw new TypeError('offline'); }),
    /Nothing was deleted/);
  for (const status of [200, 401, 403, 409, 500]) {
    await assert.rejects(deleteRecordingRequest('/api', 'one', async () => new Response('{}', { status })),
      /Nothing was deleted/);
  }
});
