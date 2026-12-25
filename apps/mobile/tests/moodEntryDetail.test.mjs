import assert from 'node:assert/strict';
import test from 'node:test';
import { entryOffsetLabel, entryTimeLabel } from '../src/features/actions/moodEntryPresentation.ts';

const entry = (id, day, status, score, time) => ({ id, status, updated_at: time,
  values: { day_key: day, mood_value: score, entry_time: time, timezone_offset_minutes: 60 } });

test('entry details use the captured offset and name it only when the reader is elsewhere', () => {
  const row = entry('late', '2026-11-17', 'confirmed', 4, '2026-11-16T23:30:00Z');
  assert.match(entryTimeLabel(row), /Nov 17, 2026/);
  const here = -new Date(row.values.entry_time).getTimezoneOffset();
  assert.equal(entryOffsetLabel({ ...row, values: { ...row.values, timezone_offset_minutes: here } }), null);
  const away = here === 330 ? 60 : 330;
  assert.equal(entryOffsetLabel({ ...row, values: { ...row.values, timezone_offset_minutes: away } }),
    away === 330 ? 'UTC+05:30' : 'UTC+01:00');
});
