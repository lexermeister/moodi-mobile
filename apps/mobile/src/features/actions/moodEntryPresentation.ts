import type { RatingEntry } from './actionTypes';

export function capturedEntryDate(entry: RatingEntry) {
  return new Date(Date.parse(entry.values.entry_time) + entry.values.timezone_offset_minutes * 60_000);
}

export function entryTimeLabel(entry: RatingEntry) {
  return capturedEntryDate(entry).toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC',
  });
}

/** The offset an entry was recorded in, only when it differs from the reader's own. */
export function entryOffsetLabel(entry: RatingEntry) {
  const offset = entry.values.timezone_offset_minutes;
  if (offset === -new Date(entry.values.entry_time).getTimezoneOffset()) return null;
  const sign = offset >= 0 ? '+' : '−';
  return `UTC${sign}${String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')}:${String(Math.abs(offset) % 60).padStart(2, '0')}`;
}

const moodNoteDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export function moodNoteDateLabel(entry: RatingEntry) {
  return moodNoteDate.format(new Date(`${entry.values.relevant_date}T12:00:00Z`));
}
