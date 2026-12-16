import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appointmentDateLabel, calendarDateValue, clockTimeValue, isSessionStarting, isUpcomingSessionSchedule, localCalendarDate, localClockTime, parseSessionTime,
  parseUpcomingSessionSchedule,
} from '../src/features/journey/upcomingSessionDateTime.ts';

test('writes appointment dates with English month names and the correct ordinal', () => {
  for (const [day, label] of [
    ['01', '1st'], ['02', '2nd'], ['03', '3rd'], ['04', '4th'], ['11', '11th'],
    ['12', '12th'], ['13', '13th'], ['21', '21st'], ['22', '22nd'], ['23', '23rd'], ['31', '31st'],
  ]) {
    assert.equal(appointmentDateLabel(localCalendarDate(`2026-01-${day}`)), `January ${label}, 2026`);
  }
  assert.equal(appointmentDateLabel(localCalendarDate('2028-02-29')), 'February 29th, 2028');
  assert.equal(appointmentDateLabel(localCalendarDate('2028-02-29'), { includeYear: false }), 'February 29th');
  for (const [day, label] of [['01', '1ˢᵗ'], ['02', '2ⁿᵈ'], ['03', '3ʳᵈ'], ['12', '12ᵗʰ']]) {
    assert.equal(appointmentDateLabel(localCalendarDate(`2026-01-${day}`), { raisedOrdinal: true }), `January ${label}, 2026`);
  }
});

test('requires a valid date and time to save, including midnight as a valid time', () => {
  assert.equal(calendarDateValue(localCalendarDate('2028-02-29')), '2028-02-29');
  assert.equal(clockTimeValue(localClockTime('00:05')), '00:05');
  assert.equal(isUpcomingSessionSchedule(undefined), false);
  assert.equal(isUpcomingSessionSchedule(null), false);
  assert.equal(isUpcomingSessionSchedule({ date: '2028-02-29', time: null }), false);
  assert.equal(isUpcomingSessionSchedule({ date: '', time: '00:00' }), false);
  assert.equal(isUpcomingSessionSchedule({ date: '2028-02-29', time: '00:00' }), true);
  assert.throws(() => parseUpcomingSessionSchedule('{"date":"2026-02-29","time":null}'), /Invalid/);
  assert.throws(() => parseUpcomingSessionSchedule('{"date":"2026-12-07","time":"24:00"}'), /Invalid/);
});

test('normalizes typed times without relying on browser time picker segments', () => {
  for (const input of ['14:30', '1430', '14.30', '2:30 PM', ' 2:30pm ']) {
    assert.equal(parseSessionTime(input), '14:30', input);
  }
  assert.equal(parseSessionTime('930'), '09:30');
  assert.equal(parseSessionTime('12 am'), '00:00');
  assert.equal(parseSessionTime('12:30 PM'), '12:30');
  assert.equal(parseSessionTime('00:00'), '00:00');
  assert.equal(parseSessionTime('09:35:01'), '09:35');
  assert.equal(parseSessionTime('23:59:59.123'), '23:59');
  assert.equal(parseSessionTime('00:00:00'), '00:00');
  for (const input of ['', '14', '24:00', '12:60', '14:30 PM', '0am', '24:00:00', '09:35:60']) {
    assert.equal(parseSessionTime(input), null, input);
  }
});

test('uses the scheduled recording greeting for the first ten minutes after the local start', () => {
  const session = { date: '2026-12-07', time: '00:00' };
  assert.equal(isSessionStarting(session, new Date(2026, 11, 6, 23, 59, 59)), false);
  assert.equal(isSessionStarting(session, new Date(2026, 11, 7, 0, 0)), true);
  assert.equal(isSessionStarting(session, new Date(2026, 11, 7, 0, 9, 59)), true);
  assert.equal(isSessionStarting(session, new Date(2026, 11, 7, 0, 10)), false);
  assert.equal(isSessionStarting({ ...session, time: null }, new Date(2026, 11, 7, 0, 0)), false);
});

test('keeps an existing date-only session editable, then persists the selected time', async () => {
  const values = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } });
  try {
    const first = await import('../src/features/journey/upcomingSessionStorage.web.ts');
    assert.equal(await first.loadUpcomingSession(), null);

    values.set('moodi.upcoming-session', '{"date":"2026-12-07","time":null}');
    const existing = await first.loadUpcomingSession();
    assert.deepEqual(existing, { date: '2026-12-07', time: null });

    const scheduled = { ...existing, time: '16:30' };
    await first.saveUpcomingSession(scheduled);

    const reopened = await import('../src/features/journey/upcomingSessionStorage.web.ts?reopened');
    assert.deepEqual(await reopened.loadUpcomingSession(), scheduled);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
