import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

// Node does not resolve Metro's extensionless TypeScript imports by itself.
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('.') && context.parentURL) {
    const candidate = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });
const { setAppClockOffset } = await import('../src/features/demo/appClock.ts');
const { plannedFor, scheduleSummary } = await import('../src/features/actions/actionSchedule.ts');
const { chooseRepeat, WEEK } = await import('../src/features/actions/repeatSchedule.ts');
const { shortTime } = await import('../src/features/actions/compactSchedule.ts');
const { todoScheduleLabel } = await import('../src/features/actions/todoDates.ts');

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const once = { date: '2026-12-27', time: '21:00', time_zone: zone, repeat: null, days: [], every_days: null,
  end_date: null, alert: 'at', date_only_time: '09:00', custom: null }; // A Sunday.
const every = (change, extra = {}) => chooseRepeat({ ...once, ...extra }, change);
const plain = value => value?.replace(/\s/g, ' ');
const label = schedule => plain(plannedFor(schedule));

test.before(() => setAppClockOffset(new Date(2026, 11, 27, 12, 30).getTime() - Date.now()));
test.after(() => setAppClockOffset(0));

test('a repeat says how often, then the time, and leaves out a start that is not news', () => {
  assert.equal(label(every({ days: WEEK })), 'Daily · 9 PM');
  assert.equal(label(every({ days: ['tuesday', 'thursday', 'saturday', 'sunday'] }, { time: '21:30' })), 'Tue, Thu, Sat, Sun · 9:30 PM');
  // Weekdays first run tomorrow, which the word already says.
  assert.equal(label(every({ days: WEEK.slice(0, 5) }, { time: '08:15' })), 'Weekdays · 8:15 AM');
  assert.equal(label(every({ days: WEEK }, { date: '2026-12-20' })), 'Daily · 9 PM');
  assert.equal(label(every({ days: WEEK }, { time: null })), 'Daily');
});

test('chosen weekdays are never called every other day, and an interval is', () => {
  const chosen = label(every({ days: ['monday', 'wednesday', 'friday', 'sunday'] }));
  assert.equal(chosen, 'Mon, Wed, Fri, Sun · 9 PM');
  assert.equal(label(every({ every_days: 2 })), 'Every 2 days · 9 PM');
  assert.equal(label(every({ every_days: 14 })), 'Every 2 weeks · 9 PM');
});

test('a repeat on one day names the day its date would have told', () => {
  assert.equal(label(every({ days: ['wednesday'] })), 'Wednesdays · 9 PM');
  assert.equal(label(every({ every_days: 7 })), 'Sundays · 9 PM');
  const { days, every_days, ...older } = { ...once, repeat: 'weekly' };
  assert.equal(label(older), 'Sundays · 9 PM');
});

test('a later start than the days suggest is named', () => {
  assert.equal(label(every({ days: WEEK }, { date: '2026-12-30' })), 'Daily · 9 PM · from Wed, Dec 30');
  assert.equal(label(every({ days: ['monday', 'friday'] }, { date: '2027-01-04' })), 'Mon, Fri · 9 PM · from Mon, Jan 4, 2027');
  assert.equal(label(every({ every_days: 2 }, { date: '2026-12-28' })), 'Every 2 days · 9 PM · from Mon, Dec 28');
});

test('something that happens once keeps its date', () => {
  assert.equal(label({ ...once, date: '2026-12-30', time: '10:30' }), 'Wed, Dec 30 · 10:30 AM');
  assert.equal(label({ ...once, date: '2027-01-03', time: '16:00' }), 'Sun, Jan 3, 2027 · 4 PM');
  assert.equal(label({ ...once, date: null }), undefined);
  assert.equal(plain(scheduleSummary({ ...once, date: null, time: null, alert: 'off' })), 'No schedule');
  assert.equal(plain(scheduleSummary(every({ days: WEEK }))), 'Daily · 9 PM · At scheduled time');
});

test('short times keep the minutes that matter', () => {
  assert.deepEqual(['00:00', '00:05', '12:00', '21:00', '21:30'].map(time => plain(shortTime(time))),
    ['12 AM', '12:05 AM', '12 PM', '9 PM', '9:30 PM']);
});

test('a to-do row says the rhythm first and names a day only when it is not today', () => {
  const todo = (schedule, due_date = schedule.date) => ({ settings: { due_date }, schedule, completed_at: null, occurrence_completions: [] });
  const now = new Date(2026, 11, 27, 12, 30);
  const read = (action, day) => plain(todoScheduleLabel(action, day, now));
  assert.equal(read(todo(every({ days: WEEK }))), 'Daily · 9 PM');
  assert.equal(read(todo(every({ days: ['wednesday'] }))), 'Wednesdays · 9 PM · Wed, Dec 30');
  assert.equal(read(todo(every({ days: WEEK }, { end_date: '2026-12-26', date: '2026-12-20' }))), 'Daily · Schedule ended');
  assert.equal(read(todo({ ...once, date: '2026-12-31', time: '10:30' })), 'Due Thu, Dec 31 · 10:30 AM');
});
