import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { agreedScheduleDetails } from '../src/features/actions/actionPresentation.ts';
import { occursOn } from '../src/features/actions/moodSchedule.ts';
import { isRecordRatingCandidate } from '../src/features/actions/actionTypes.ts';
import { chooseDate, chooseRepeat, firstOccurrence, isSuggestedSchedule, repeatLabel, suggestedPlan, toggleDay,
  WEEK } from '../src/features/actions/repeatSchedule.ts';
import { nextTodoOccurrence } from '../src/features/actions/todoDates.ts';

const plan = { date: '2026-12-28', time: null, time_zone: 'Asia/Dubai', repeat: null, days: [], every_days: null,
  end_date: null, alert: 'off', date_only_time: '09:00', custom: null }; // A Monday.
const day = key => ({ key, weekday: (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7 });
const dates = schedule => Array.from({ length: 15 }, (_, index) => `${index < 4 ? '2026-12' : '2027-01'}-${
  String(index < 4 ? 28 + index : index - 3).padStart(2, '0')}`).filter(key => occursOn(schedule, day(key)));
const at = value => new Date(value);
const suggestion = { date: '2026-12-30', time: '19:15', time_zone: 'Asia/Dubai', duration_days: null };

test('a repeat follows the chosen weekdays or an interval, and older saved repeats still work', () => {
  const mixed = chooseRepeat(plan, { days: ['friday', 'monday', 'wednesday'] });
  assert.deepEqual(mixed.days, ['monday', 'wednesday', 'friday']);
  assert.deepEqual(dates(mixed), ['2026-12-28', '2026-12-30', '2027-01-01', '2027-01-04', '2027-01-06', '2027-01-08', '2027-01-11']);
  const interval = chooseRepeat(plan, { every_days: 2 });
  assert.deepEqual(dates(interval), ['2026-12-28', '2026-12-30', '2027-01-01', '2027-01-03', '2027-01-05', '2027-01-07', '2027-01-09', '2027-01-11']);
  assert.deepEqual(dates({ ...interval, end_date: '2027-01-01' }), ['2026-12-28', '2026-12-30', '2027-01-01']);
  const { days, every_days, ...older } = { ...plan, repeat: 'weekly' };
  assert.deepEqual(dates(older), ['2026-12-28', '2027-01-04', '2027-01-11']);
  assert.equal(dates({ ...older, repeat: 'daily' }).length, 15);
  assert.deepEqual(dates(chooseRepeat(mixed, null)), ['2026-12-28']);
});

test('the repeat sent to the server always carries the value older versions understand', () => {
  assert.equal(chooseRepeat(plan, { days: WEEK }).repeat, 'daily');
  assert.equal(chooseRepeat(plan, { days: WEEK.slice(0, 5) }).repeat, 'weekdays');
  assert.equal(chooseRepeat(plan, { days: ['monday', 'friday'] }).repeat, 'weekly');
  assert.equal(chooseRepeat(plan, { every_days: 3 }).repeat, 'weekly');
  const off = chooseRepeat({ ...plan, repeat: 'daily', days: WEEK, end_date: '2027-01-01' }, null);
  assert.deepEqual([off.repeat, off.days, off.every_days, off.end_date], [null, [], null, null]);
});

test('repeats read the way people say them', () => {
  const label = change => repeatLabel(chooseRepeat(plan, change));
  assert.equal(label({ days: WEEK }), 'Daily');
  assert.equal(label({ days: WEEK.slice(0, 5) }), 'Weekdays');
  assert.equal(label({ days: ['monday'] }), 'Weekly');
  assert.equal(label({ days: ['monday', 'wednesday', 'friday'] }), 'Mon, Wed, Fri');
  assert.equal(label({ every_days: 2 }), 'Every 2 days');
  assert.equal(label({ every_days: 14 }), 'Every 2 weeks');
  assert.equal(label(null), null);
});

test('the first date always falls on a chosen day', () => {
  // Turning Monday off moves the start to the next chosen day.
  const mixed = chooseRepeat(plan, { days: ['monday', 'thursday'] });
  assert.equal(toggleDay(mixed, 'monday').date, '2026-12-31');
  assert.equal(toggleDay(mixed, 'tuesday').date, '2026-12-28');
  assert.equal(chooseDate(mixed, '2026-12-29').date, '2026-12-31');
  // A weekly action follows the date instead.
  const weekly = chooseDate(chooseRepeat(plan, { days: ['monday'] }), '2026-12-30');
  assert.deepEqual([weekly.date, weekly.days], ['2026-12-30', ['wednesday']]);
  assert.equal(chooseDate(chooseRepeat(plan, { every_days: 2 }), '2026-12-29').date, '2026-12-29');
  assert.equal(chooseDate(mixed, null).date, null);
});

test('one repeat day always stays on', () => {
  const weekly = chooseRepeat(plan, { days: ['monday'] });
  assert.equal(toggleDay(weekly, 'monday'), weekly);
});

test('a suggestion fills the whole schedule', () => {
  assert.deepEqual(suggestedPlan(suggestion, plan), { ...plan, date: '2026-12-30', time: '19:15' });
  const nightly = suggestedPlan({ ...suggestion, days: WEEK, duration_days: 14 }, plan, at('2026-12-28T08:00Z'));
  assert.deepEqual([nightly.date, nightly.end_date, nightly.repeat], ['2026-12-30', '2027-01-12', 'daily']);
  const everyOther = suggestedPlan({ ...suggestion, every_days: 2, time_zone: null }, { ...plan, time_zone: 'Europe/Belgrade' }, at('2026-12-28T08:00Z'));
  assert.deepEqual([everyOther.every_days, everyOther.time_zone, everyOther.end_date], [2, 'Europe/Belgrade', null]);
});

test('a rhythm without a known start begins on its next day', () => {
  const undated = { ...suggestion, date: null, days: ['thursday'] };
  assert.equal(suggestedPlan(undated, plan, at('2026-12-28T08:00Z')).date, '2026-12-31');
  // With no date at all, the schedule still opens with the suggested time, and asks for the date.
  assert.deepEqual(suggestedPlan({ ...suggestion, date: null, time_required: true }, plan), { ...plan, date: null, time: '19:15' });
  assert.equal(firstOccurrence('2026-12-28', []), '2026-12-28');
});

test('a repeat approved late starts on its next day and keeps its agreed length', () => {
  const late = change => suggestedPlan({ ...suggestion, date: '2026-12-28', ...change }, plan, at('2026-12-31T08:00Z'));
  assert.equal(late({ days: ['monday', 'friday'] }).date, '2027-01-01');
  assert.deepEqual([late({ days: WEEK, duration_days: 14 }).date, late({ days: WEEK, duration_days: 14 }).end_date], ['2026-12-31', '2027-01-13']);
  assert.equal(late({ every_days: 2 }).date, '2027-01-01');
  assert.equal(late({ every_days: 3 }).date, '2026-12-31');
  // A single action keeps the day that was agreed, so it shows as overdue.
  assert.equal(late({}).date, '2026-12-28');
});

test('mood suggestions from older summaries keep the previous reading of the session', () => {
  const older = { time: '20:30', time_zone: 'Asia/Dubai', duration_days: 7 };
  assert.equal(isSuggestedSchedule(older), true);
  assert.equal(suggestedPlan(older, plan), null);
  assert.equal(suggestedPlan(null, plan), null);
});

test('a repeat starts from today in its own timezone, not the phone’s', () => {
  // Sunday evening in Los Angeles is already Monday in Dubai.
  const now = at('2026-12-28T01:00Z');
  const sundays = { ...suggestion, date: null, days: ['sunday'], duration_days: 7 };
  const dubai = suggestedPlan(sundays, plan, now);
  assert.deepEqual([dubai.date, dubai.end_date], ['2027-01-03', '2027-01-09']);
  const losAngeles = suggestedPlan({ ...sundays, time_zone: null }, { ...plan, time_zone: 'America/Los_Angeles' }, now);
  assert.deepEqual([losAngeles.date, losAngeles.end_date], ['2026-12-27', '2027-01-02']);
});

test('damaged suggestions are refused with the rest of the summary', () => {
  assert.equal(isSuggestedSchedule({ ...suggestion, days: ['monday'], every_days: null, time_required: true }), true);
  for (const damage of [{ date: '2026-02-30' }, { days: ['someday'] }, { every_days: 1 }, { time: '7pm' }, { time_required: 'yes' }]) {
    assert.equal(isSuggestedSchedule({ ...suggestion, ...damage }), false);
  }
  assert.equal(isRecordRatingCandidate(null), false);
});

test('the agreed wording is not repeated beside a suggested schedule', () => {
  const candidate = { exact_task: 'Practice breathing', timing: 'Before lunch', frequency: 'Every other day' };
  const schedule = { date: '2026-12-30', time: '12:00', repeat: 'weekly' };
  assert.deepEqual(agreedScheduleDetails({ ...candidate, suggested_schedule: suggestion }, schedule), []);
  assert.deepEqual(agreedScheduleDetails({ ...candidate, suggested_schedule: { ...suggestion, date: null, days: ['monday'] } }, schedule), []);
  assert.equal(agreedScheduleDetails(candidate, schedule).length, 2);
});

test('the next to-do date is found for intervals longer than a week', () => {
  const action = { settings: { due_date: '2026-12-28' }, completed_at: null, schedule: chooseRepeat(plan, { every_days: 14 }) };
  assert.equal(nextTodoOccurrence(action, new Date('2026-12-29T08:00:00Z')), '2027-01-11');
});

test('every setup card asks for a time that the agreement needs', () => {
  for (const card of ['Activity', 'Practice', 'RecordMood', 'Todo']) {
    const source = readFileSync(new URL(`../src/features/actions/${card}SetupCard.tsx`, import.meta.url), 'utf8');
    assert.match(source, /timeRequired=\{timeRequired\}/);
    assert.match(source, /scheduleReady\(schedule, [^)]*timeRequired\)/);
  }
});
