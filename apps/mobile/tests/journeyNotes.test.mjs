import assert from 'node:assert/strict';
import test from 'node:test';
import { completedActionTimeline } from '../src/features/journey/completedActionTimeline.ts';
import { latestNotes, notesSince, readJourneyNotes } from '../src/features/journey/journeyNotes.ts';
import { actionTimeLabel } from '../src/features/journey/sessionPresentation.ts';

const at = (day, hour) => new Date(`2026-12-${day}T${String(hour).padStart(2, '0')}:00:00`).toISOString();
const note = (id, day, created, values = {}) => ({ id, day: `2026-12-${day}`, text: `Note ${id}`, feeling: null, for_session: false,
  created_at: created, updated_at: created, revision: 1, ...values });
const session = (id, day, hour) => ({ id, createdAt: at(day, hour), sessionDate: `2026-12-${day}`, durationMs: 1, sizeBytes: 1, fileName: id });
const ids = entries => entries.map(item => item.id);

test('notes sit on their own day, newest first, beside other entries', () => {
  const mood = { id: 'm1', status: 'confirmed', values: { mood_value: 5, entry_time: at(24, 18) } };
  const notes = [note('old', 22, at(24, 9)), note('first', 24, at(24, 9)), note('second', 24, at(24, 20)), note('older-too', 22, at(24, 10))];
  const [entries] = completedActionTimeline([], [mood], [], [], [], notes);
  assert.deepEqual(ids(entries), ['note:second', 'mood:m1', 'note:first', 'note:older-too', 'note:old']);
});

test('a note about an earlier day is filed with that part of the journey', () => {
  const groups = completedActionTimeline([session('s2', 20, 15), session('s1', 10, 15)], [], [], [], [],
    [note('after', 21, at(24, 9)), note('between', 15, at(24, 9)), note('before', '05', at(24, 9))]);
  assert.deepEqual(groups.map(ids), [['note:after'], ['note:between'], ['note:before']]);
});

test('a note about an earlier day shows that day without a made-up time', (t) => {
  // Date labels omit the year only when it matches the app's current year.
  t.mock.method(Date, 'now', () => new Date(2026, 11, 24, 12).getTime());
  const [entries] = completedActionTimeline([], [], [], [], [], [note('today', 24, at(24, 9)), note('past', 22, at(24, 9))]);
  assert.match(actionTimeLabel(entries[0]), /Dec 24 · 9:00\sAM/);
  assert.equal(actionTimeLabel(entries[1]).includes(':'), false);
  assert.match(actionTimeLabel(entries[1]), /Dec 22/);
});

test('session prep offers the notes since the last session, including that day', () => {
  const notes = [note('c', 24, at(24, 9)), note('b', 20, at(20, 18)), note('a', 19, at(20, 18))];
  assert.deepEqual(notesSince(notes, '2026-12-20').map(item => item.id), ['c', 'b']);
  assert.deepEqual(notesSince(notes, null).map(item => item.id), ['c', 'b', 'a']);
});

test('a choice that was just saved is used until the list has caught up', () => {
  const listed = [note('a', 24, at(24, 9)), note('b', 24, at(24, 9), { revision: 4 })];
  const saved = [note('a', 24, at(24, 9), { revision: 2, for_session: true }), note('b', 24, at(24, 9), { revision: 3 }),
    note('deleted', 24, at(24, 9))];
  assert.deepEqual(latestNotes(listed, saved).map(item => [item.id, item.revision]), [['a', 2], ['b', 4]]);
});

test('an unexpected response is refused instead of shown', () => {
  const good = note('a', 24, at(24, 9), { feeling: 'Hurt', for_session: true });
  assert.deepEqual(readJourneyNotes({ notes: [good] }), [good]);
  for (const bad of [null, {}, { notes: [{ ...good, text: 5 }] }, { notes: [{ ...good, day: '2026-13-40' }] },
    { notes: [{ ...good, for_session: 'yes' }] }, { notes: [{ ...good, revision: 0 }] }]) assert.equal(readJourneyNotes(bad), null);
});
