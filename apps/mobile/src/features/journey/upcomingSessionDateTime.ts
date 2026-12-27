import type { Ref } from 'react';

export type UpcomingSessionDraft = {
  date: string;
  time: string | null;
};

export type UpcomingSessionSchedule = UpcomingSessionDraft & { time: string };

export function sameAppointment(first: UpcomingSessionDraft | null | undefined, second: UpcomingSessionDraft | null | undefined) {
  return first?.date === second?.date && (first?.time ?? null) === (second?.time ?? null);
}

export type SessionDateTimeFieldsHandle = {
  read: () => UpcomingSessionDraft;
};

export type SessionDateTimeFieldsProps = {
  ref?: Ref<SessionDateTimeFieldsHandle>;
  schedule: UpcomingSessionDraft;
  onChange: (schedule: UpcomingSessionDraft) => void;
  disabled: boolean;
  dateOnly?: boolean;
  compactDate?: boolean;
  dark?: boolean;
  dateOptional?: boolean;
  dateLabel?: string;
  maximumDate?: Date;
};

export function localCalendarDate(value: string) {
  return new Date(`${value}T12:00:00`);
}

const appointmentMonth = new Intl.DateTimeFormat('en-US', { month: 'long', calendar: 'gregory' });
/** Keep the ordinal as real letters so the UI can style it, not as fake Unicode superscripts. */
export function appointmentDateParts(date: Date, { includeYear = true } = {}) {
  const day = date.getDate();
  const suffix = day >= 11 && day <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][day % 10] ?? 'th');
  return { month: appointmentMonth.format(date), day, suffix, year: includeYear ? date.getFullYear() : undefined };
}

export function appointmentDateLabel(date: Date, options: { includeYear?: boolean } = {}) {
  const { month, day, suffix, year } = appointmentDateParts(date, options);
  return `${month} ${day}${suffix}${year === undefined ? '' : `, ${year}`}`;
}

export function localClockTime(value: string) {
  return new Date(`2000-01-01T${value}:00`);
}

function twoDigits(value: number) {
  return String(value).padStart(2, '0');
}

export function calendarDateValue(date: Date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

export function clockTimeValue(date: Date) {
  return `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}

export function parseSessionTime(text: string): string | null {
  const value = text.trim();
  // Some browser time controls include seconds, but appointments store whole minutes.
  const browserTime = /^((?:[01]\d|2[0-3]):[0-5]\d):[0-5]\d(?:\.\d{1,3})?$/.exec(value);
  if (browserTime) return browserTime[1];

  const match = /^(\d{1,2})(?:[:.]?([0-5]\d))?\s*(am|pm)?$/i.exec(value);
  if (!match) return null;

  const [, hourText, minutes, period] = match;
  const hour = Number(hourText);
  if (period) {
    if (hour < 1 || hour > 12) return null;
    return `${twoDigits(hour % 12 + (period.toLowerCase() === 'pm' ? 12 : 0))}:${minutes ?? '00'}`;
  }
  if (!minutes || hour > 23) return null;
  return `${twoDigits(hour)}:${minutes}`;
}

export function sessionTimeLabel(time: string) {
  return localClockTime(time).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function isCalendarDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) &&
    calendarDateValue(localCalendarDate(value)) === value;
}

function isClockTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isUpcomingSessionSchedule(value: UpcomingSessionDraft | null | undefined): value is UpcomingSessionSchedule {
  return !!value && isCalendarDate(value.date) && isClockTime(value.time);
}

export function isSessionStarting(schedule: UpcomingSessionDraft | null, now: Date) {
  if (!isUpcomingSessionSchedule(schedule)) return false;
  const startsAt = new Date(`${schedule.date}T${schedule.time}:00`);
  const elapsed = now.getTime() - startsAt.getTime();
  return elapsed >= 0 && elapsed < 10 * 60_000;
}

export function parseUpcomingSessionSchedule(raw: string): UpcomingSessionDraft {
  const value: unknown = JSON.parse(raw);
  if (typeof value !== 'object' || value === null || !('date' in value) || !('time' in value) ||
      !isCalendarDate(value.date) || (value.time !== null && !isClockTime(value.time))) {
    throw new Error('Invalid upcoming session schedule.');
  }
  // Keep previously saved dates available for editing when their time is missing.
  return { date: value.date, time: value.time };
}
