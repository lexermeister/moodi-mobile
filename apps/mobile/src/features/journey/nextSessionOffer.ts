import { appNow } from '../demo/appClock.ts';
import { sessionDateLabel } from './sessionPresentation.ts';
import {
  calendarDateValue, isCalendarDate, isUpcomingSessionSchedule, localCalendarDate, sessionTimeLabel,
  type UpcomingSessionDraft,
} from './upcomingSessionDateTime.ts';

/** The next session both people settled, as the server checked it. A null time was not clear. */
export type NextSessionOffer = UpcomingSessionDraft & { draft_id: string };

export function parseNextSessionOffer(value: unknown): NextSessionOffer | null {
  if (value === null) return null;
  const { draft_id, date, time } = value as { draft_id?: unknown; date?: unknown; time?: unknown };
  if (typeof draft_id !== 'string' || !isCalendarDate(date) ||
      !(time === null || (typeof time === 'string' && isUpcomingSessionSchedule({ date, time })))) {
    throw new Error('Invalid next session.');
  }
  return { draft_id, date, time };
}

/** “Sun, Jan 3, 2027 · 4:00 PM”, the same words Journey uses for the appointment. */
export function appointmentLabel(draft: UpcomingSessionDraft) {
  return [sessionDateLabel(localCalendarDate(draft.date)), draft.time && sessionTimeLabel(draft.time)]
    .filter(Boolean).join(' · ');
}

function isOver(draft: UpcomingSessionDraft, now: Date) {
  return isUpcomingSessionSchedule(draft)
    ? new Date(`${draft.date}T${draft.time}:00`) <= now : draft.date < calendarDateValue(now);
}

export function sameAppointment(first: UpcomingSessionDraft | null | undefined, second: UpcomingSessionDraft | null | undefined) {
  return first?.date === second?.date && (first?.time ?? null) === (second?.time ?? null);
}

/** What the card asks. It asks nothing when the day has passed or Journey already has this appointment. */
export function nextSessionQuestion(offer: NextSessionOffer | null, current: UpcomingSessionDraft | null, now = appNow()) {
  if (!offer || isOver(offer, now)) return null;
  const kept = current && !isOver(current, now) ? current : null;
  const sameDay = kept?.date === offer.date;
  if (sameDay && kept?.time && (!offer.time || kept.time === offer.time)) return null;
  return { needsTime: !offer.time, replaces: kept && !(sameDay && !kept.time) ? kept : null };
}
