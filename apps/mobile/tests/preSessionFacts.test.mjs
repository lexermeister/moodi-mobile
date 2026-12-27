import assert from 'node:assert/strict';
import test from 'node:test';
import { coverageNotes, isIntervalFacts, outcomeCounts, plotRatings, ratingDetails } from '../src/features/journey/preSessionFacts.ts';

const start = '2026-12-19';
const end = '2026-12-25';
const ratings = [
  { day: start, value: 0 },
  { day: '2026-12-20', value: 7 },
  { day: '2026-12-23', value: 3 },
];
const facts = {
  time_zone: 'UTC', eligible_days: 7, partial_first_day: false, actions: [],
  metrics: [{ metric: 'mood', number: 1, ratings, rated_days: 3, low: 0, high: 7 }],
};

test('plot uses calendar spacing and connects only adjacent days with a confirmed rating', () => {
  const plot = plotRatings(ratings, start, end);
  assert.equal(plot[0].x, 0);
  assert.equal(plot[0].y, 1);
  assert.equal(plot[1].x, 1 / 6);
  assert.deepEqual(plot.map(point => point.connected), [false, true, false]);
  assert.equal(plot[2].x, 4 / 6);
  assert.deepEqual(ratingDetails(ratings, start, end).map(row => row.value), [0, 7, null, 3, null]);
  assert.deepEqual(plotRatings([{ day: start, value: 0 }], start, start), [{ x: 0.5, y: 1, connected: false }]);
});

test('facts decoder rejects duplicate days, out-of-period values and fabricated coverage', () => {
  assert.ok(isIntervalFacts(facts, start, end));
  const bad = structuredClone(facts);
  bad.metrics[0].ratings[2].day = '2026-12-20';
  assert.equal(isIntervalFacts(bad, start, end), false);
  bad.metrics[0].ratings[2].day = '2026-12-27';
  assert.equal(isIntervalFacts(bad, start, end), false);
  bad.metrics[0].ratings[2].day = '2026-12-23';
  bad.eligible_days = 6;
  assert.equal(isIntervalFacts(bad, start, end), false);
});

test('the day of the report is told apart from a day without a rating', () => {
  const gaps = 'Gaps show days without a saved rating.';
  const today = /^\S+ \S+ is the day of this report\. It has no rating\.$/;
  const days = count => Array.from({ length: count }, (_, index) => ({ day: `2026-12-${19 + index}`, value: 5 }));
  const notes = (...series) => coverageNotes({ ...facts, metrics: series.map(ratings =>
    ({ ...facts.metrics[0], ratings, rated_days: ratings.length })) }, end);
  assert.deepEqual(notes(days(7)), []);
  assert.equal(notes(days(6)).length, 1, 'Only the last day is missing, so there is no other gap to explain');
  assert.match(notes(days(6))[0], today);
  assert.deepEqual(notes(ratings).map(note => note === gaps || today.test(note)), [true, true]);
  assert.deepEqual(notes([ratings[0], { day: end, value: 4 }]), [gaps]);
  assert.deepEqual(notes(days(7), days(6)), [gaps], 'Another measure was rated on the last day');
  assert.deepEqual(notes(), []);
});

test('missing and started drafts are separate from recorded outcomes', () => {
  const action = { kind: 'todo', title: 'Fictional to-do', schedule: 'unknown', in_progress: false, records: [] };
  assert.deepEqual(outcomeCounts(action), []);
  assert.deepEqual(outcomeCounts({ ...action, in_progress: true }), []);
  assert.deepEqual(outcomeCounts({ ...action, in_progress: true, records: [
    { day: start, outcome: 'completed', reported_date_only: false },
    { day: end, outcome: 'skipped', reported_date_only: false },
  ] }), [{ outcome: 'completed', count: 1 }, { outcome: 'skipped', count: 1 }]);
});


test('report facts accept an optional note alongside the recorded outcome', () => {
  const withNote = { ...facts, actions: [{
    kind: 'todo', title: 'Fictional to-do', schedule: 'recorded', in_progress: false,
    records: [{ day: start, outcome: 'partly_completed', reported_date_only: false, note: 'I wrote a draft.' }],
  }] };
  assert.equal(isIntervalFacts(withNote, start, end), true);
  assert.deepEqual(outcomeCounts(withNote.actions[0]), [{ outcome: 'partly_completed', count: 1 }]);
  withNote.actions[0].records[0].note = 27;
  assert.equal(isIntervalFacts(withNote, start, end), false);
});
