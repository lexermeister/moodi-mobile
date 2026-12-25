import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarDateValue } from '../src/features/journey/upcomingSessionDateTime.ts';
import { visibleActivityRows } from '../src/features/actions/todayActivityRows.ts';

const today = '2026-12-25';
const tomorrow = '2026-12-26';
const entry = (date, status = 'confirmed') => ({
  status, relevant_date: date, created_at: '2026-12-25T19:00:00Z',
});

test('Today hides individually logged activities and practices until the next local day', () => {
  const activity = { action: 'walk', attempts: [entry(today)] };
  const practice = { action: 'breathing', attempts: [entry(today, 'draft'), entry(today)] };
  const pending = { action: 'gardening', attempts: [entry(today, 'draft')] };
  assert.deepEqual(visibleActivityRows([activity, practice, pending], today)
    .map(row => row.action), ['gardening']);
  assert.deepEqual(visibleActivityRows([activity, practice, pending], tomorrow)
    .map(row => row.action), ['walk', 'breathing', 'gardening']);
});

test('Today uses the reported day and falls back to the local creation day for older reports', () => {
  const oldReport = entry('2026-12-24');
  const legacy = entry(null);
  const local = new Date(legacy.created_at);
  const date = calendarDateValue(local);
  local.setDate(local.getDate() + 1);
  const nextLocalDay = calendarDateValue(local);
  const activity = { action: 'walk', attempts: [oldReport] };
  const legacyActivity = { action: 'cycling', attempts: [legacy] };
  assert.deepEqual(visibleActivityRows([activity], today), [{ action: 'walk', latest: oldReport }]);
  assert.deepEqual(visibleActivityRows([legacyActivity], date), []);
  assert.deepEqual(visibleActivityRows([legacyActivity], nextLocalDay), [{ action: 'cycling', latest: legacy }]);
});
