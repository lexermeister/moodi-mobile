import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calendarDateValue, clockTimeValue, isUpcomingSessionSchedule, localCalendarDate, localClockTime, parseUpcomingSessionSchedule,
} from '../src/features/journey/upcomingSessionDateTime.ts';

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
