import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { HOME_ROWS, homeRows, todayRead } from '../src/features/actions/homeRows.ts';

// Node does not resolve Metro's extensionless TypeScript imports by itself.
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('.') && context.parentURL) {
    const candidate = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });
const { plannedNow } = await import('../src/features/actions/actionSchedule.ts');

const source = path => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const zone = 'America/New_York';
// Monday, January 4, 2027, 3 PM in New York.
const now = new Date('2027-01-04T20:00:00Z');
const localDay = '2027-01-04';
const week = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

const repeat = (days, time, date = localDay, extra = {}) => ({ date, time, time_zone: zone, repeat: days.length === 7 ? 'daily' : 'weekly',
  days, every_days: null, end_date: null, alert: 'at', date_only_time: null, custom: null, ...extra });
const mood = (id = 'mood', schedule = repeat(week, '21:00')) => ({ id, type: 'record_mood', state: 'active', settings: {}, schedule });
const breathing = (id = 'breathing', schedule = repeat(['monday', 'wednesday', 'friday', 'sunday'], '21:30')) =>
  ({ id, type: 'practise_relaxation_breathing', state: 'active', settings: { exact_task: 'Breathe slowly', technique: null }, schedule });
const activity = (id, name, schedule) =>
  ({ id, type: 'do_enjoyable_or_meaningful_activity', state: 'active', settings: { agreed_activity: name }, schedule });
const todo = (id, due_date, change = {}) => ({ id, type: 'todo', state: 'active', title: id, completed_at: null,
  settings: { exact_task: id, due_date }, ...change });
const open = (...actions) => actions.map(action => ({ action, started: false }));
const list = (rows, actions, options) => {
  const { due, next } = homeRows(rows, actions, { localDay, now, ...options });
  return { due: [...due], next: next.map(row => `${row.action.id} ${row.day} ${row.when}`) };
};

test('right after Maya’s plan is approved, today’s two rows come first and the email says it is for later', () => {
  const plan = [mood(), breathing(), todo('email', '2027-01-07')];
  assert.deepEqual(list(open(...plan), plan), { due: ['mood', 'breathing'], next: ['email 2027-01-07 Later'] });
});

test('a finished check-in is topped up with its next day, never with today', () => {
  const plan = [mood(), breathing(), todo('email', '2027-01-07')];
  assert.deepEqual(list(open(plan[1], plan[2]), plan),
    { due: ['breathing'], next: ['mood 2027-01-05 Tomorrow', 'email 2027-01-07 Later'] });
  assert.deepEqual(list(open(plan[2]), plan),
    { due: [], next: ['mood 2027-01-05 Tomorrow', 'breathing 2027-01-06 Later', 'email 2027-01-07 Later'] });
});

test('only the read that found a check-in closed for today can offer its next day', () => {
  const plan = [mood(), breathing()];
  // The breathing was read again after the approval and the mood check-in was not, so nothing is said about the mood.
  const early = [todayRead([], []), todayRead(open(plan[1]), [plan[1]], now)];
  assert.deepEqual(list(early.flatMap(read => read.items), early.flatMap(read => read.rest)), { due: ['breathing'], next: [] });
  const done = todayRead([], [plan[0]], now);
  assert.deepEqual(list([], done.rest).next, ['mood 2027-01-05 Tomorrow']);
  const home = source('features/actions/PendingCheckIns.tsx');
  assert.match(home, /read\?\.day === day \? read\.rest : \[\]/);
  assert.match(home, /\[\.\.\.rest, \.\.\.actions\.data\?\.filter\(isTodoAction\)/, 'The shared list speaks only for to-dos');
});

test('a full day is not topped up, and nothing is invented for a short plan', () => {
  const walk = activity('walk', 'Walk', repeat(week, '08:00'));
  const three = [mood(), breathing(), walk];
  const swim = activity('swim', 'Swim', repeat(['tuesday'], '08:00', '2027-01-05'));
  assert.deepEqual(list(open(...three), [...three, swim]), { due: ['mood', 'breathing', 'walk'], next: [] });
  assert.deepEqual(list([], [mood()]), { due: [], next: ['mood 2027-01-05 Tomorrow'] });
  assert.deepEqual(list([], []), { due: [], next: [] });
});

test('Home never lists more than five rows, or four under the session row, and keeps started check-ins', () => {
  const many = Array.from({ length: 7 }, (_, index) => todo(`task-${index}`, null));
  const started = { action: mood(), started: true };
  assert.deepEqual(list([...open(...many), started], many).due, ['mood', 'task-0', 'task-1', 'task-2', 'task-3']);
  assert.equal(list([...open(...many), started], many, { limit: HOME_ROWS.max - 1 }).due.length, 4);
  const later = many.map((item, index) => todo(item.id, `2027-01-1${index}`));
  assert.equal(list(open(...later), later).next.length, 5, 'An open to-do keeps its place while there is room');
  assert.deepEqual(list(open(mood(), breathing(), ...later.slice(0, 1)), [mood(), breathing(), later[0]]).next,
    ['task-0 2027-01-10 Later']);
});

test('one row for each action, and one for a practice that two sessions agreed', () => {
  const again = breathing('again', repeat(['tuesday'], '21:30', '2027-01-05'));
  assert.deepEqual(list(open(breathing()), [breathing(), again]), { due: ['breathing'], next: [] });
  assert.deepEqual(list([], [breathing(), again]).next, ['again 2027-01-05 Tomorrow']);
  assert.deepEqual(list([], [mood(), mood()]).next, ['mood 2027-01-05 Tomorrow']);
});

test('no next row without a planned day: ended, one-time, unscheduled, finished or inactive', () => {
  const ended = mood('ended', repeat(week, '21:00', '2026-12-28', { end_date: localDay }));
  const once = mood('once', { ...repeat([], '21:00'), repeat: null });
  const loose = breathing('loose', undefined);
  const undated = breathing('undated', { ...repeat([], null, null), repeat: null });
  const old = { ...mood('old'), state: 'superseded' };
  const done = todo('done', '2027-01-07', { completed_at: '2027-01-04T10:00:00Z' });
  delete loose.schedule;
  assert.deepEqual(list([], [ended, once, loose, undated, old, done]).next, []);
  assert.deepEqual(list([], [mood('ahead', { ...repeat([], '09:00', '2027-01-05'), repeat: null })]).next, ['ahead 2027-01-05 Tomorrow']);
});

test('the nearest day comes first, then the earlier time, and an interval counts from its first day', () => {
  const everyThree = activity('call', 'Call a friend', repeat([], '18:00', '2027-01-01', { every_days: 3, repeat: 'weekly' }));
  const early = activity('walk', 'Walk', repeat(week, '08:00'));
  assert.deepEqual(list([], [everyThree, mood(), early]).next,
    ['walk 2027-01-05 Tomorrow', 'mood 2027-01-05 Tomorrow', 'call 2027-01-07 Later']);
});

test('a repeating to-do shows its next open day, and one finished early skips ahead', () => {
  const plants = change => todo('plants', localDay, { schedule: repeat(week, '09:00'), occurrence_completions: [], ...change });
  assert.deepEqual(list([], [plants({ occurrence_completions: [{ local_date: localDay, completed_at: '' }] })]).next, ['plants 2027-01-05 Tomorrow']);
  assert.deepEqual(list([], [plants({ occurrence_completions: [localDay, '2027-01-05'].map(local_date => ({ local_date, completed_at: '' })) })]).next,
    ['plants 2027-01-06 Later']);
});

test('tomorrow is counted in the time zone the action was planned in', () => {
  // 11:30 PM on Monday in New York is already Tuesday in Dubai.
  const late = new Date('2027-01-05T04:30:00Z');
  const dubai = mood('dubai', { ...repeat(week, '21:00'), time_zone: 'Asia/Dubai' });
  assert.deepEqual(list([], [mood()], { now: late }).next, ['mood 2027-01-05 Tomorrow']);
  assert.deepEqual(list([], [dubai], { now: late }).next, ['dubai 2027-01-06 Tomorrow']);
});

test('a repeat that is due today shows its time, not the day it once started', () => {
  const plain = schedule => plannedNow(schedule).replace(/\s/g, ' ');
  assert.equal(plain(repeat(['monday', 'friday'], '21:30')), '9:30 PM');
  assert.match(plain({ ...repeat([], '09:00', '2027-01-03'), repeat: null }), /Jan 3.* · 9:00 AM$/, 'A one-time plan keeps its date');
  assert.match(plain(repeat(['monday', 'friday'], null)), /Jan 4.* · Mon, Fri$/);
});

test('a later row opens the plan or the to-do, never a check-in', () => {
  const row = source('features/actions/NextActionRow.tsx');
  assert.match(row, /pathname: '\/actions\/\[actionId\]\/schedule'/);
  assert.doesNotMatch(row, /openPractice|openActivity|openMood|useScheduledCheckInOpeners/);
  const wave = source('features/shell/useWaveTools.ts');
  assert.match(wave, /homeRows\(verified.homeOpen, verified.homeRest/);
  const suggestions = wave.slice(wave.indexOf('const suggestions = waveSuggestions'), wave.indexOf('const selection ='));
  assert.doesNotMatch(suggestions, /homeRows|NextRow|selection/, 'The suggestion chips remain immediate');
  assert.match(wave, /early \? openTodoAction\(action, null/);
  assert.match(wave, /: setUpcoming\(row\)/, 'Future recurring actions open preview, not check-in');
});

test('a changed start date makes the unrecorded occurrence due today in either schedule zone, but not twice', async () => {
  const { isMoodActionDue, hasConfirmedMoodForToday } = await import('../src/features/actions/moodSchedule.ts');
  const { chooseDate } = await import('../src/features/actions/repeatSchedule.ts');
  const instant = new Date('2026-12-27T17:19:00Z'); // 18:19 Belgrade, 21:19 Dubai
  for (const time_zone of ['Europe/Belgrade', 'Asia/Dubai']) {
    const tomorrow = mood('mood', repeat(week, '20:00', '2026-12-28', { time_zone }));
    const options = { now: instant, localDay: '2026-12-27' };
    assert.equal(isMoodActionDue(tomorrow, instant), false);
    assert.deepEqual(list([], [tomorrow], options).next, ['mood 2026-12-28 Tomorrow']);
    const rescheduled = { ...tomorrow, schedule: chooseDate(tomorrow.schedule, '2026-12-27') };
    assert.equal(isMoodActionDue(rescheduled, instant), true);
    assert.equal(hasConfirmedMoodForToday(rescheduled, [], instant), false);
    assert.deepEqual(list(open(rescheduled), [rescheduled], options), { due: ['mood'], next: [] });
    assert.equal(hasConfirmedMoodForToday(rescheduled, [{ status: 'confirmed', values: { relevant_date: '2026-12-27' } }], instant), true);
    assert.deepEqual(list([], [rescheduled], options), { due: [], next: ['mood 2026-12-28 Tomorrow'] });
  }
});

test('timezone labels are hidden for device-zone plans and readable for a different persisted zone', async () => {
  const { foreignScheduleZoneLabel } = await import('../src/features/actions/scheduleFormatting.ts');
  assert.equal(foreignScheduleZoneLabel('Europe/Belgrade', 'Europe/Belgrade'), null);
  assert.equal(foreignScheduleZoneLabel('Asia/Dubai', 'Europe/Belgrade'), 'Dubai time');
  assert.equal(foreignScheduleZoneLabel('Europe/Belgrade', 'Asia/Dubai'), 'Belgrade time');
  assert.equal(foreignScheduleZoneLabel('Asia/Dubai', 'Asia/Dubai'), null);
  assert.equal(foreignScheduleZoneLabel('invalid zone', 'Asia/Dubai'), null);
  const ui = source('features/actions/ActionScheduleCard.tsx');
  assert.doesNotMatch(ui, /accessibilityLabel="Timezone"|row\('zone'/);
});
