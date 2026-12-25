import type { MoodCadence, MoodMeasurement, RecordRatingActionSettings, RecordRatingCandidate } from './actionTypes';

export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const EXACT_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function suggestedCadence(frequency: string | null): MoodCadence {
  const value = frequency?.toLowerCase() ?? '';
  if (/weekdays|monday to friday|monday through friday/.test(value)) return 'weekdays';
  if (/weekly|once a week|each week/.test(value)) return 'weekly';
  return 'daily';
}

export function suggestedExactTime(timing: string | null): string {
  const match = timing?.match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*([ap])\.?m\b/i);
  if (match) {
    const hours = Number(match[1]) % 12 + (match[3].toLowerCase() === 'p' ? 12 : 0);
    return `${String(hours).padStart(2, '0')}:${match[2] ?? '00'}`;
  }
  return timing?.match(/\b((?:[01]\d|2[0-3]):[0-5]\d)\b/)?.[1] ?? '';
}

// Never treat an explicitly named UAE/Serbian time as the device's current timezone.
export function suggestedScheduleTimeZone(timing: string | null): string | undefined {
  const iana = timing?.match(/\b[A-Za-z]+\/[A-Za-z_]+(?:\/[A-Za-z_]+)?\b/)?.[0];
  if (iana) return iana;
  if (/\b(?:Dubai|Abu Dhabi|UAE) (?:local )?time\b/i.test(timing ?? '')) return 'Asia/Dubai';
  if (/\b(?:Belgrade|Serbia|Serbian) (?:local )?time\b/i.test(timing ?? '')) return 'Europe/Belgrade';
  if (/\bUTC\b/i.test(timing ?? '')) return 'UTC';
  return undefined;
}

export function initialReminderTime(timing: string | null): string {
  return suggestedExactTime(timing) || '20:00';
}

export type MoodSchedule = { cadence: MoodCadence; time: string; weeklyWeekday: number | null; timeZone: string };

export function scheduleFromCandidate(candidate: RecordRatingCandidate, deviceZone: string): MoodSchedule {
  return {
    cadence: suggestedCadence(candidate.frequency),
    time: candidate.suggested_schedule?.time ?? initialReminderTime(candidate.timing),
    weeklyWeekday: null,
    timeZone: candidate.suggested_schedule?.time_zone ?? deviceZone,
  };
}

export function validMoodSchedule(schedule: MoodSchedule) {
  return EXACT_TIME.test(schedule.time) && Boolean(schedule.timeZone) &&
    (schedule.cadence !== 'weekly' || (schedule.weeklyWeekday !== null &&
      Number.isInteger(schedule.weeklyWeekday) && schedule.weeklyWeekday >= 0 && schedule.weeklyWeekday <= 6));
}

export function scheduleFromSettings(settings: RecordRatingActionSettings, deviceZone: string): MoodSchedule {
  return {
    cadence: settings.cadence ?? suggestedCadence(settings.frequency),
    time: settings.preferred_check_in_time ?? initialReminderTime(settings.timing),
    weeklyWeekday: settings.weekly_weekday ?? null,
    timeZone: settings.preferred_time_zone ?? deviceZone,
  };
}

export function moodScheduleFields(schedule: MoodSchedule) {
  return { cadence: schedule.cadence, weekly_weekday: schedule.cadence === 'weekly' ? schedule.weeklyWeekday : null,
    preferred_check_in_time: schedule.time, preferred_time_zone: schedule.timeZone };
}

export const MOOD_MEASUREMENTS: { id: MoodMeasurement; label: string }[] = [
  { id: 'mood', label: 'Mood' },
  { id: 'energy', label: 'Energy' },
  { id: 'sleep_quality', label: 'Sleep quality' },
  { id: 'motivation', label: 'Motivation' },
];

export function measurementLabels(measurements: MoodMeasurement[]) {
  return MOOD_MEASUREMENTS.filter(item => measurements.includes(item.id)).map(item => item.label).join(', ');
}

export function toggleMeasurement(current: MoodMeasurement[], measurement: MoodMeasurement) {
  if (measurement === 'mood') return current;
  return MOOD_MEASUREMENTS.map(item => item.id).filter(id =>
    id === measurement ? !current.includes(id) : current.includes(id));
}

export function moodSettingsFromCandidate(
  candidate: RecordRatingCandidate,
  measurements: MoodMeasurement[],
  schedule: MoodSchedule,
  origin: RecordRatingActionSettings['schedule_origin'] = 'user_selected',
): RecordRatingActionSettings | null {
  if (!candidate.configuration || !candidate.frequency || !candidate.reference_period || !validMoodSchedule(schedule)) return null;
  const duration = candidate.suggested_schedule?.duration_days ?? null;
  return {
    what_to_record: measurements,
    exact_task: candidate.exact_task,
    frequency: candidate.frequency,
    timing: candidate.timing,
    reference_period: candidate.reference_period,
    configuration: candidate.configuration,
    start_date: duration === null ? null : candidate.start_date,
    end_date: duration === null ? null : candidate.end_date,
    duration_kind: duration === null ? 'ongoing' : 'fixed',
    duration_days: duration,
    ...moodScheduleFields(schedule),
    schedule_origin: origin,
  };
}

export function moodSettingsForLink(candidate: RecordRatingCandidate, measurements: MoodMeasurement[],
  existing: RecordRatingActionSettings): RecordRatingActionSettings | null {
  if (!candidate.configuration || !candidate.frequency || !candidate.reference_period) return null;
  return { ...existing, what_to_record: measurements, exact_task: candidate.exact_task,
    frequency: candidate.frequency, timing: candidate.timing, reference_period: candidate.reference_period,
    configuration: candidate.configuration };
}
