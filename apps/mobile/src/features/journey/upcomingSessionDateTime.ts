import type { Ref } from 'react';

export type UpcomingSessionDraft = {
  date: string;
  time: string | null;
};

export type UpcomingSessionSchedule = UpcomingSessionDraft & { time: string };

export type SessionDateTimeFieldsHandle = {
  read: () => UpcomingSessionDraft;
};

export type SessionDateTimeFieldsProps = {
  ref?: Ref<SessionDateTimeFieldsHandle>;
  schedule: UpcomingSessionDraft;
  onChange: (schedule: UpcomingSessionDraft) => void;
  disabled: boolean;
  dateOnly?: boolean;
  dateLabel?: string;
  maximumDate?: Date;
};

export function localCalendarDate(value: string) {
  return new Date(`${value}T12:00:00`);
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
  const match = /^(\d{1,2})(?:[:.]?([0-5]\d))?\s*(am|pm)?$/i.exec(text.trim());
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

export function parseSessionDate(text: string): string | null {
  const input = text.trim();
  const yearFirst = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(input);
  const dayFirst = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})\.?$/.exec(input) ??
    /^(\d{2})(\d{2})(\d{4})$/.exec(input);
  const parts = yearFirst?.slice(1) ?? dayFirst?.slice(1).reverse();
  if (!parts) return null;

  const [year, month, day] = parts;
  const date = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return isCalendarDate(date) ? date : null;
}

function isClockTime(value: unknown): value is string {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function isUpcomingSessionSchedule(value: UpcomingSessionDraft | null | undefined): value is UpcomingSessionSchedule {
  return !!value && isCalendarDate(value.date) && isClockTime(value.time);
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
