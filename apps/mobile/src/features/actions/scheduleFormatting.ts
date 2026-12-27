import type { MoodSchedulePreview, RecordRatingActionSettings } from './actionTypes';
import { WEEKDAYS } from './moodSetup';
import { appNow } from '../demo/appClock.ts';

export function formatClockTime(value: string) {
  const [hours, minutes] = value.split(':').map(Number);
  const date = new Date(2000, 0, 1, hours, minutes);
  return new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

function sentenceCase(value: string) {
  return value ? `${value[0].toUpperCase()}${value.slice(1)}` : value;
}

export function formatActionCadence(settings: RecordRatingActionSettings) {
  if (settings.duration_kind === 'unscheduled') return 'Record when you want to';
  if (settings.preferred_check_in_time) {
    const frequency = settings.cadence === 'weekdays' ? 'Weekdays' : settings.cadence === 'weekly'
      ? `Weekly on ${WEEKDAYS[settings.weekly_weekday ?? 0]}` : 'Daily';
    return `${frequency} at ${formatClockTime(settings.preferred_check_in_time)}`;
  }
  return [sentenceCase(settings.frequency), sentenceCase(settings.timing ?? '')]
    .filter(Boolean)
    .join(' · ');
}

export function formatActionDuration(settings: RecordRatingActionSettings) {
  if (settings.duration_kind === 'unscheduled') return 'No end date';
  return settings.duration_kind === 'ongoing'
    ? 'Ongoing'
    : `${settings.duration_days ?? 1} days`;
}

export function formatNextReminder(preview: MoodSchedulePreview, now = appNow()) {
  const { next_reminder_state: state, next_reminder_at: instant, action } = preview;
  if (state === 'due') return 'Due now';
  if (state === 'scheduled' && instant) {
    const timeZone = action.settings.preferred_time_zone ?? 'UTC';
    const date = new Date(instant);
    const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const label = day.format(date) === day.format(now) ? 'Today' : new Intl.DateTimeFormat(undefined,
      { timeZone, weekday: 'short', month: 'short', day: 'numeric' }).format(date);
    return `${label}, ${new Intl.DateTimeFormat(undefined, { timeZone, hour: 'numeric', minute: '2-digit' }).format(date)}`;
  }
  switch (state) {
    case 'off': return 'Reminders are off';
    case 'needs_schedule': return 'Choose a schedule';
    case 'unavailable': return 'Reminders currently unavailable';
    case 'unsupported': return 'Reminders unavailable for this mood scale';
    default: return 'No upcoming reminder';
  }
}

/** Show only a non-device schedule zone, in readable language rather than an editable IANA field. */
export function foreignScheduleZoneLabel(zone: string, deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  try {
    const canonical = (timeZone: string) => new Intl.DateTimeFormat('en-US', { timeZone }).resolvedOptions().timeZone;
    if (canonical(zone) === canonical(deviceZone)) return null;
    const city = zone.split('/').at(-1)?.replaceAll('_', ' ');
    // UTC and fixed offsets are better expressed with their standard readable name.
    const name = !city || zone.startsWith('Etc/') || !zone.includes('/')
      ? new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortGeneric' })
        .formatToParts(appNow()).find(part => part.type === 'timeZoneName')?.value
      : city + ' time';
    return name ?? null;
  } catch {
    return null;
  }
}
