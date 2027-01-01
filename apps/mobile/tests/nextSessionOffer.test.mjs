import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { appointmentLabel, nextSessionQuestion, parseNextSessionOffer } from '../src/features/journey/nextSessionOffer.ts';
import { sameAppointment } from '../src/features/journey/upcomingSessionDateTime.ts';
import { setAppClockOffset } from '../src/features/demo/appClock.ts';

const offer = { draft_id: 'sha256:one', date: '2027-01-03', time: '16:00' };
const sunday = new Date(2026, 11, 27, 12, 30);
const plain = value => value.replaceAll('\u202f', ' ');

test('accepts a checked offer, one without a clear time, and nothing at all', () => {
  assert.deepEqual(parseNextSessionOffer(offer), offer);
  assert.deepEqual(parseNextSessionOffer({ ...offer, time: null }), { ...offer, time: null });
  assert.equal(parseNextSessionOffer(null), null);
  for (const wrong of [{}, { ...offer, draft_id: 3 }, { ...offer, date: '2027-02-30' }, { ...offer, time: '4 pm' }, { ...offer, time: undefined }]) {
    assert.throws(() => parseNextSessionOffer(wrong), /Invalid next session/);
  }
});

test('asks to confirm the exact day and time when Journey has nothing', (t) => {
  t.mock.method(Date, 'now', () => sunday.getTime());
  assert.deepEqual(nextSessionQuestion(offer, null, sunday), { needsTime: false, replaces: null });
  assert.match(plain(appointmentLabel(offer)), /^Sun, Jan 3, 2027 · 4:00 PM$/);
  // A date saved without a time is completed, not replaced.
  assert.deepEqual(nextSessionQuestion(offer, { date: '2027-01-03', time: null }, sunday), { needsTime: false, replaces: null });
});

test('asks for a time that was not clear and never makes one up', (t) => {
  t.mock.method(Date, 'now', () => sunday.getTime());
  const open = { ...offer, time: null };
  assert.deepEqual(nextSessionQuestion(open, null, sunday), { needsTime: true, replaces: null });
  assert.match(appointmentLabel(open), /^Sun, Jan 3, 2027$/);
  // The patient already chose a time for that day.
  assert.equal(nextSessionQuestion(open, { date: '2027-01-03', time: '11:00' }, sunday), null);
});

test('names the appointment it would replace and stays quiet when Journey already agrees', () => {
  const other = { date: '2027-01-06', time: '10:00', time_zone: 'Asia/Dubai' };
  assert.deepEqual(nextSessionQuestion(offer, other, sunday), { needsTime: false, replaces: other });
  const later = { date: '2027-01-03', time: '17:00' };
  assert.deepEqual(nextSessionQuestion(offer, later, sunday), { needsTime: false, replaces: later });
  assert.equal(nextSessionQuestion(offer, { date: '2027-01-03', time: '16:00' }, sunday), null);
  // The session that just ended is not an appointment anyone would lose.
  assert.deepEqual(nextSessionQuestion(offer, { date: '2026-12-27', time: '11:00' }, sunday), { needsTime: false, replaces: null });
});

test('follows the demo clock and stops asking once the session has started', () => {
  assert.ok(nextSessionQuestion(offer, null, new Date(2027, 0, 3, 15, 59)));
  assert.equal(nextSessionQuestion(offer, null, new Date(2027, 0, 3, 16, 0)), null);
  assert.ok(nextSessionQuestion({ ...offer, time: null }, null, new Date(2027, 0, 3, 23, 0)));
  assert.equal(nextSessionQuestion({ ...offer, time: null }, null, new Date(2027, 0, 4, 0, 0)), null);
  try {
    setAppClockOffset(new Date(2027, 0, 3, 9, 0).getTime() - Date.now());
    assert.ok(nextSessionQuestion(offer, null));
    setAppClockOffset(new Date(2027, 0, 4, 9, 0).getTime() - Date.now());
    assert.equal(nextSessionQuestion(offer, null), null);
  } finally {
    setAppClockOffset(0);
  }
});

test('notices when the offer or the appointment changed in another tab', () => {
  assert.equal(sameAppointment(offer, { date: '2027-01-03', time: '16:00', time_zone: 'UTC' }), true);
  assert.equal(sameAppointment(offer, { ...offer, time: '17:00' }), false);
  assert.equal(sameAppointment(null, undefined), true);
  assert.equal(sameAppointment(null, offer), false);
});

test('only the patient’s own summary can show the offer', async () => {
  const root = new URL('../src/', import.meta.url);
  const files = (await readdir(root, { recursive: true })).filter(name => /\.tsx?$/.test(name));
  const users = [];
  for (const name of files) {
    if (/['/]NextSessionCard'|nextSessionApi'/.test(await readFile(new URL(name, root), 'utf8'))) users.push(name.split('/').at(-1));
  }
  assert.deepEqual(users.sort(), ['JourneySummary.tsx', 'NextSessionCard.tsx']);
});
