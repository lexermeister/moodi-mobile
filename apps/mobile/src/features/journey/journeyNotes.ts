import { calendarDateValue, isCalendarDate, localCalendarDate } from './upcomingSessionDateTime.ts';

/** Something the person chose to keep between sessions, in their own words. */
export type JourneyNote = {
  id: string;
  day: string;
  text: string;
  feeling: string | null;
  /** They plan to bring it up. It is a reminder to themselves and shares nothing. */
  for_session: boolean;
  created_at: string;
  updated_at: string;
  revision: number;
};
export type JourneyNoteValues = Pick<JourneyNote, 'text' | 'feeling' | 'for_session'>;

export const noteLimits = { text: 1500, feeling: 500 } as const;

export function isJourneyNote(value: unknown): value is JourneyNote {
  if (!value || typeof value !== 'object') return false;
  const note = value as Record<keyof JourneyNote, unknown>;
  return typeof note.id === 'string' && isCalendarDate(note.day) && typeof note.text === 'string' && Boolean(note.text.trim()) &&
    (note.feeling === null || typeof note.feeling === 'string') && typeof note.for_session === 'boolean' &&
    [note.created_at, note.updated_at].every(time => typeof time === 'string' && !Number.isNaN(Date.parse(time))) &&
    Number.isSafeInteger(note.revision) && (note.revision as number) > 0;
}

export function readJourneyNotes(value: unknown): JourneyNote[] | null {
  const notes = value && typeof value === 'object' ? (value as { notes?: unknown }).notes : null;
  return Array.isArray(notes) && notes.every(isJourneyNote) ? notes : null;
}

/** True when the note is about the day it was written, so its time means something. */
export function writtenThatDay(note: Pick<JourneyNote, 'day' | 'created_at'>) {
  return calendarDateValue(new Date(note.created_at)) === note.day;
}

/** Where a note sits in Journey. One about an earlier day has no known time, so it sits in the middle of that day. */
export function noteMoment(note: Pick<JourneyNote, 'day' | 'created_at'>) {
  if (writtenThatDay(note)) return note.created_at;
  const day = localCalendarDate(note.day);
  day.setHours(12, 0, 0, 0);
  return day.toISOString();
}

/** A list can arrive after a newer save. Using the older copy would make the next change look like a conflict. */
export function latestNotes(listed: JourneyNote[], saved: JourneyNote[]) {
  return listed.map(note => saved.findLast(item => item.id === note.id && item.revision > note.revision) ?? note);
}

/** What could come up next time. The order on the day of the session is unknown, so that day is included. */
export function notesSince(notes: JourneyNote[], sessionDay: string | null) {
  return sessionDay ? notes.filter(note => note.day >= sessionDay) : notes;
}
