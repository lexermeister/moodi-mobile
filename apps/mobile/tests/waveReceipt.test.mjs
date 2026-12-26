import assert from 'node:assert/strict';
import test from 'node:test';
import { dayLabel, receiptSummary } from '../src/features/shell/waveReceipt.ts';

const today = '2026-12-25';
const base = { kind: 'activity', action_id: 'a1', entry_id: 'e1', title: 'Take a five-minute walk', day: today,
  occurrence_date: null, time: null, outcome: 'completed', actual_minutes: null, mood_value: null, mood_label: null };
const summary = values => receiptSummary({ ...base, ...values }, today);

test('a receipt repeats what was saved and opens that entry', () => {
  assert.deepEqual(summary({ actual_minutes: 5 }), {
    title: 'Take a five-minute walk', detail: 'Completed · 5 min · Today', entry: 'activity:e1' });
  assert.deepEqual(summary({ kind: 'practice', outcome: 'partly_completed', title: 'Breathing', day: '2026-12-24' }), {
    title: 'Breathing', detail: 'Partly completed · Yesterday', entry: 'practice:e1' });
});

test('a mood receipt shows the rating, and links only when Journey has it', () => {
  assert.deepEqual(summary({ kind: 'mood', title: 'Mood', outcome: null, mood_value: 8 }), {
    title: 'Mood logged', detail: '8/10 · Today', entry: 'mood:e1' });
  const words = summary({ kind: 'mood', title: 'Mood', outcome: null, mood_label: 'Calm' });
  assert.equal(words.detail, 'Calm · Today');
  assert.equal(words.entry, null);
});

test('a mood receipt names every measure that was saved with it', () => {
  const both = summary({ kind: 'mood', title: 'Mood', outcome: null, mood_value: 5, energy_value: 3 });
  assert.deepEqual(both, { title: 'Mood logged', detail: 'Mood 5/10 · Energy 3/10 · Today', entry: 'mood:e1' });
  const all = summary({ kind: 'mood', title: 'Mood', outcome: null, mood_label: 'Flat', energy_value: 0,
    sleep_quality_value: 6, motivation_value: 4 });
  assert.equal(all.detail, 'Flat · Energy 0/10 · Sleep quality 6/10 · Motivation 4/10 · Today');
});

test('a note receipt opens the note without repeating its words', () => {
  assert.deepEqual(summary({ kind: 'note', action_id: null, title: 'Note', outcome: null }), {
    title: 'Note saved', detail: 'Today', entry: 'note:e1' });
  assert.equal(dayLabel('2026-12-24', today), 'Yesterday');
});

test('a to-do receipt keeps its own wording and occurrence', () => {
  assert.deepEqual(summary({ kind: 'todo', title: 'Send the form', outcome: 'skipped' }), {
    title: 'Send the form', detail: 'Not done · Today', entry: 'todo:a1' });
  assert.equal(summary({ kind: 'todo', occurrence_date: today }).entry, 'todo:a1:' + today);
});

test('a reminder receipt names the time and has no journal entry', () => {
  const result = summary({ kind: 'reminder', title: 'Send the form', outcome: null, entry_id: null, day: '2026-12-26', time: '14:00' });
  assert.equal(result.title, 'Reminder set');
  assert.match(result.detail, /^Send the form · Tomorrow · 2:00\sPM$/);
  assert.equal(result.entry, null);
});

test('an older day is written out', () => {
  assert.match(summary({ day: '2026-12-20' }).detail, /^Completed · .*20/);
});
