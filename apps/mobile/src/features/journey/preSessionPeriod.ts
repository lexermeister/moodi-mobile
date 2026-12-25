import { appointmentDateLabel, localCalendarDate } from './upcomingSessionDateTime';

export function briefPeriodLabel(start: string, end: string, raisedOrdinal = false) {
  const startDay = localCalendarDate(start);
  const endDay = localCalendarDate(end);
  const endLabel = appointmentDateLabel(endDay, { raisedOrdinal });
  if (start === end) return endLabel;
  const startLabel = appointmentDateLabel(startDay, {
    includeYear: startDay.getFullYear() !== endDay.getFullYear(), raisedOrdinal,
  });
  return `${startLabel} – ${endLabel}`;
}
