import assert from 'node:assert/strict';
import test from 'node:test';
import { isMoodMeasurements, isRecordRatingCandidate, isLegacyRatingCandidate, isRatingAction, isRatingEntry } from '../src/features/actions/actionTypes.ts';
import { initialReminderTime, moodSettingsForLink, moodSettingsFromCandidate, moodScheduleFields, scheduleFromCandidate, scheduleFromSettings, suggestedExactTime, suggestedScheduleTimeZone, toggleMeasurement, validMoodSchedule } from '../src/features/actions/moodSetup.ts';
import { hasConfirmedMoodForToday, isMoodActionDue } from '../src/features/actions/moodSchedule.ts';

const candidate = {
  id: 'C1', type: 'record_mood', actor: 'client', state: 'review_ready',
  what_to_record: ['mood', 'energy', 'motivation'], exact_task: 'Record mood and motivation',
  source_excerpt: 'I will record them', source_ids: ['S1'], unknowns: [],
  frequency: 'as needed', timing: null, reference_period: 'whole day',
  start_date: null, end_date: null, duration_days: 14,
  configuration: { input_kind: 'numeric_0_10', context_enabled: true, scale_origin: 'moodi_default',
    scale: { id: 'overall-day-mood-0-10-v1', construct: 'overall_day_mood', minimum: 0,
      maximum: 10, minimum_label: 'worst', maximum_label: 'best', direction: 'low_to_high', version: '1' } },
};

test('accepts combined backend candidates and legacy mood candidates without selection', () => {
  assert.equal(isRecordRatingCandidate(candidate), true);
  const { what_to_record, ...legacy } = candidate;
  assert.equal(isRecordRatingCandidate(legacy), true);
  assert.equal(isRecordRatingCandidate({ ...candidate, type: 'record_rating' }), false);
  assert.equal(isLegacyRatingCandidate({ ...candidate, type: 'record_rating', metric: 'mood' }), true);
  assert.equal(isRecordRatingCandidate({ ...candidate, what_to_record: ['mood', 'stress'] }), false);
});

test('selection keeps Mood and toggles optional measurements without duplicates', () => {
  let selection = ['mood', 'energy'];
  selection = toggleMeasurement(selection, 'mood');
  assert.deepEqual(selection, ['mood', 'energy']);
  selection = toggleMeasurement(selection, 'energy');
  selection = toggleMeasurement(selection, 'motivation');
  assert.deepEqual(selection, ['mood', 'motivation']);
  assert.equal(isMoodMeasurements(selection), true);
  assert.equal(isMoodMeasurements(['energy']), false);
  assert.equal(isMoodMeasurements(['mood', 'mood']), false);
});

test('review defaults to 8 PM while keeping an exact time heard in the session', () => {
  assert.equal(initialReminderTime(null), '20:00');
  assert.equal(initialReminderTime('around eight in the evening'), '20:00');
  assert.equal(initialReminderTime('9:30 PM'), '21:30');
  assert.equal(initialReminderTime('at 7 am'), '07:00');
  assert.equal(initialReminderTime('at 19:15'), '19:15');
});

test('review keeps the confirmed-window suggestion separate from legacy duration and device defaults', () => {
  const finite = { ...candidate, what_to_record: ['mood'], frequency: 'every evening',
    timing: 'eight thirty in the evening, Dubai time', reference_period: 'whole day',
    start_date: '2027-05-10', end_date: '2027-05-16',
    suggested_schedule: { time: '20:30', time_zone: 'Asia/Dubai', duration_days: 7 } };
  assert.equal(isRecordRatingCandidate(finite), true);
  const schedule = scheduleFromCandidate(finite, 'America/New_York');
  assert.deepEqual(schedule, { cadence: 'daily', time: '20:30', weeklyWeekday: null, timeZone: 'Asia/Dubai' });
  const reviewed = moodSettingsFromCandidate(finite, ['mood'], schedule);
  assert.equal(reviewed.duration_kind, 'fixed');
  assert.equal(reviewed.duration_days, 7);
  assert.equal(reviewed.start_date, '2027-05-10');
  assert.equal(reviewed.end_date, '2027-05-16');
  assert.equal(reviewed.preferred_check_in_time, '20:30');
  assert.equal(reviewed.preferred_time_zone, 'Asia/Dubai');
  assert.equal(isMoodActionDue({ settings: reviewed, state: 'active' }, new Date('2027-05-16T16:30:00Z')), true);
  assert.equal(isMoodActionDue({ settings: reviewed, state: 'active' }, new Date('2027-05-17T16:30:00Z')), false);
});

test('existing schedule is prefilled from persisted preferences and retained when linking a new session', () => {
  const schedule = { cadence: 'weekly', time: '21:00', weeklyWeekday: 0, timeZone: 'Europe/Belgrade' };
  const previous = moodSettingsFromCandidate(candidate, ['mood'], schedule, 'moodi_default');
  const linked = moodSettingsForLink({ ...candidate, frequency: 'every day', timing: '19:00' }, ['mood', 'energy'], previous);
  assert.deepEqual(scheduleFromSettings(linked, 'America/New_York'), schedule);
  assert.equal(linked.frequency, 'every day');
  assert.equal(linked.timing, '19:00');
  assert.equal(linked.schedule_origin, 'moodi_default');
  assert.equal(validMoodSchedule({ ...schedule, weeklyWeekday: 7 }), false);
  assert.equal(moodScheduleFields({ ...schedule, cadence: 'daily' }).weekly_weekday, null);
  const legacy = { ...previous, cadence: null, weekly_weekday: null, preferred_check_in_time: null, preferred_time_zone: null };
  assert.equal(scheduleFromSettings(legacy, 'America/New_York').timeZone, 'America/New_York');
});

test('setup saves reviewed measurements and exact weekly schedule without expiry', () => {
  const schedule = { cadence: 'weekly', time: '20:00', weeklyWeekday: 1, timeZone: 'Europe/Belgrade' };
  const settings = moodSettingsFromCandidate(candidate, ['mood', 'motivation'], schedule);
  assert.deepEqual(settings.what_to_record, ['mood', 'motivation']);
  assert.equal(settings.duration_kind, 'ongoing');
  for (const key of ['start_date', 'end_date', 'duration_days']) {
    assert.equal(settings[key], null);
  }
  assert.equal(settings.cadence, 'weekly');
  assert.equal(settings.weekly_weekday, 1);
  assert.equal(settings.preferred_check_in_time, '20:00');
  assert.equal(settings.preferred_time_zone, 'Europe/Belgrade');
  const action = { id: 'a1', type: 'record_mood', state: 'active', recording_id: 'r1',
    transcript_version: 'v1', candidate_id: 'C1', source_ids: ['S1'], source_excerpt: 'I will record them',
    settings, created_at: '2026-11-16T10:00:00Z', revision: 1 };
  assert.equal(isRatingAction(action), true);
  assert.equal(moodSettingsFromCandidate({ ...candidate, configuration: null }, ['mood'], schedule), null);
  assert.equal(moodSettingsFromCandidate(candidate, ['mood'], { ...schedule, time: '8 pm' }), null);
  assert.equal(moodSettingsFromCandidate(candidate, ['mood'], { ...schedule, weeklyWeekday: null }), null);
  assert.equal(isMoodActionDue(action, new Date('2026-11-17T12:00:00Z')), true);
  assert.equal(isMoodActionDue(action, new Date('2026-11-18T12:00:00Z')), false);
  const entry = { status: 'confirmed', values: { entry_time: '2026-11-17T23:30:00Z', day_key: '2026-11-17' } };
  assert.equal(hasConfirmedMoodForToday(action, [entry], new Date('2026-11-18T07:00:00Z')), true);
  assert.equal(hasConfirmedMoodForToday(action, [entry], new Date('2026-11-19T07:00:00Z')), false);
});

test('entry parser accepts backend mood values including zero', () => {
  const entry = { id: 'e1', action_id: 'a1', status: 'confirmed', revision: 1,
    revision_history: [], idempotency_key: 'confirm-e1', created_at: 'now', updated_at: 'now', confirmed_at: 'now',
    values: { relevant_date: '2026-11-16', entry_time: '2026-11-16T10:00:00Z', timezone_offset_minutes: 0,
      day_key: '2026-11-16', mood_value: 0, mood_label: null, context: null, scale_id: 'overall-day-mood-0-10-v1' } };
  assert.equal(isRatingEntry(entry), true);
  assert.equal(isRatingEntry({ ...entry, values: { ...entry.values, mood_value: undefined } }), false);
});

test('read explicit dotted clock times and local zones without defaulting to a different city', () => {
  assert.equal(suggestedExactTime('Second evening, 7:15 p.m. Dubai time'), '19:15');
  assert.equal(suggestedExactTime('8:30 a.m.'), '08:30');
  assert.equal(suggestedScheduleTimeZone('7:15 p.m. Dubai time'), 'Asia/Dubai');
  assert.equal(suggestedScheduleTimeZone('8:30 Belgrade time'), 'Europe/Belgrade');
  assert.equal(suggestedScheduleTimeZone('8:30 America/New_York'), 'America/New_York');
  assert.equal(suggestedScheduleTimeZone('after breakfast'), undefined);
});
