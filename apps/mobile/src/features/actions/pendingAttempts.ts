import type { ActionSchedule } from './actionSchedule';
import { dayInZone, occursOn } from './moodSchedule.ts';
import type { ActivityOutcome } from './activityTypes';
import { appNow } from '../demo/appClock.ts';

type Attempt = {
  status: 'draft' | 'confirmed';
  outcome: ActivityOutcome | null;
  relevant_date?: string | null;
  created_at: string;
};

function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Agreed once: "Once", "just once", "one time", "once this week". Never "once daily" or "once a week". */
export function isOneTime(agreed: string | null) {
  return /^(?:just\s+)?(?:once|one[- ]time)(?:\s+(?:this|before|by)\b.*)?[.!]?$/i.test(agreed?.trim() ?? '');
}

function severalTimesADay(agreed: string) {
  return /\b(?:twice|(?:[2-9]|\d{2,}|two|three|four|five|several)\s*(?:x|times))\s+(?:a|per|each|every)?\s*(?:day|daily)\b/i.test(agreed) ||
    /\bmorning\b.*\b(?:evening|night|bed(?:time)?)\b/i.test(agreed);
}

/**
 * Whether an activity or practice still belongs on Today. A confirmed check-in moves to Journey until the next day,
 * matching mood check-ins. Something agreed once leaves only when it was completed. Drafts always stay reachable.
 * Agreements we cannot read as one-time or several-a-day use the daily rule, so nothing disappears for good.
 */
export function isAttemptPending(
  { frequency, timing }: { frequency: string | null; timing: string | null },
  attempts: readonly Attempt[],
  now = appNow(),
  schedule?: ActionSchedule,
) {
  if (attempts.some(attempt => attempt.status === 'draft')) return true;
  const confirmed = attempts.filter(attempt => attempt.status === 'confirmed');
  if (schedule) {
    if (!schedule.date) return confirmed.length === 0;
    const today = dayInZone(now, schedule.time_zone);
    return occursOn(schedule, today) && !confirmed.some(attempt =>
      (attempt.relevant_date ?? dayInZone(new Date(attempt.created_at), schedule.time_zone).key) === today.key);
  }
  if (isOneTime(frequency) && confirmed.some(attempt => attempt.outcome === 'completed')) return false;
  if (severalTimesADay(`${frequency ?? ''} ${timing ?? ''}`)) return true;
  const today = localDay(now);
  return !confirmed.some(attempt => (attempt.relevant_date ?? localDay(new Date(attempt.created_at))) === today);
}
