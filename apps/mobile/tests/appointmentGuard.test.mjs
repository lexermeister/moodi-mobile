import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import test, { beforeEach } from 'node:test';

registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('.') && context.parentURL) {
    for (const suffix of ['.web.ts', '.ts']) {
      const candidate = new URL(specifier + suffix, context.parentURL);
      if (existsSync(candidate)) return next(candidate.href, context);
    }
  }
  return next(specifier, context);
}, load(url, context, next) {
  // Its error class uses a parameter property, which Node only transforms on request.
  if (!url.endsWith('/actionsApi.ts')) return next(url, context);
  return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'transform' }) };
} });

process.env.EXPO_PUBLIC_API_URL = 'http://moodi.test';
const device = new Map();
globalThis.localStorage = { getItem: key => device.get(key) ?? null, setItem: (key, value) => device.set(key, value) };
const { AppointmentChangedError, loadUpcomingSession, replaceUpcomingSession, saveUpcomingSession } =
  await import('../src/features/journey/sharedUpcomingSessionStorage.ts');

const agreed = { date: '2027-01-03', time: '16:00' };
const elsewhere = { date: '2027-01-06', time: '10:00', time_zone: 'UTC' };
const same = (first, second) => JSON.stringify(first) === JSON.stringify(second);
let server;

beforeEach(() => {
  device.clear();
  server = { appointment: null, supported: true, writes: [], beforeWrite: () => {} };
  globalThis.fetch = async (url, init) => {
    const path = new URL(url).pathname;
    if (!server.supported) return Response.json({ detail: 'Not Found' }, { status: 404 });
    if (init?.method !== 'PUT') {
      assert.equal(path, '/reminders/session/settings');
      return Response.json({ enabled: false, lead_hours: 24, appointment: server.appointment });
    }
    assert.equal(path, '/reminders/session/appointment');
    server.beforeWrite();
    const { expected, ...appointment } = JSON.parse(init.body);
    server.writes.push(JSON.parse(init.body));
    if (expected !== undefined && !same(expected, server.appointment)) return Response.json({ detail: 'It changed.' }, { status: 409 });
    server.appointment = appointment;
    return Response.json({ enabled: false, lead_hours: 24, appointment });
  };
});

test('saves over exactly what was shown and keeps the appointment’s own time zone', async () => {
  await replaceUpcomingSession(agreed, null);
  assert.equal(server.writes[0].expected, null, 'Null says that nothing was there');
  assert.deepEqual(await loadUpcomingSession(), { ...agreed, time_zone: server.appointment.time_zone });
  server.appointment = elsewhere;
  await replaceUpcomingSession(agreed, { date: elsewhere.date, time: elsewhere.time });
  assert.deepEqual(server.appointment, { ...agreed, time_zone: 'UTC' });
  assert.deepEqual(server.writes[1].expected, elsewhere);
});

test('a change made before the save is never overwritten', async () => {
  for (const shown of [null, agreed, { ...elsewhere, time: '11:00' }]) {
    server.appointment = elsewhere;
    await assert.rejects(replaceUpcomingSession({ ...agreed, time: '17:00' }, shown), AppointmentChangedError);
    assert.deepEqual(server.appointment, elsewhere);
  }
  assert.deepEqual(server.writes, [], 'Nothing was sent');
});

test('a change made between the last read and the write is caught by the server', async () => {
  for (const start of [null, { ...agreed, time_zone: 'UTC' }]) {
    server.appointment = start;
    server.beforeWrite = () => { server.appointment = elsewhere; };
    await assert.rejects(replaceUpcomingSession({ ...agreed, time: '17:00' }, start), AppointmentChangedError);
    assert.deepEqual(server.appointment, elsewhere);
  }
});

test('other failures stay failures, and an older server keeps the date on this device', async () => {
  const { fetch } = globalThis;
  globalThis.fetch = async (url, init) => init?.method === 'PUT' ? Response.json({ detail: 'Down' }, { status: 502 }) : fetch(url, init);
  await assert.rejects(replaceUpcomingSession(agreed, null), error => !(error instanceof AppointmentChangedError));
  globalThis.fetch = fetch;
  server.supported = false;
  await replaceUpcomingSession(agreed, null);
  assert.deepEqual(await loadUpcomingSession(), agreed);
  await assert.rejects(replaceUpcomingSession({ ...agreed, time: '17:00' }, null), AppointmentChangedError);
  assert.deepEqual(await loadUpcomingSession(), agreed);
});

test('Journey’s own editor saves as before', async () => {
  server.appointment = elsewhere;
  await saveUpcomingSession(agreed);
  assert.deepEqual(server.writes, [{ ...agreed, time_zone: 'UTC' }]);
});

test('the card has no way to save without the guard', () => {
  const card = readFileSync(new URL('../src/features/journey/NextSessionCard.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(card, /saveUpcomingSession|storeSessionAppointment/);
  assert.equal(card.match(/replaceUpcomingSession\(/g).length, 1);
  assert.equal(card.split('<UpcomingSessionEditor ').length, 2);
  assert.ok(card.includes('save={value => save(value, editing.replaces)}'), 'The editor saves over what it opened with');
});
