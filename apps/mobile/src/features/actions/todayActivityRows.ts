import { calendarDateValue } from '../journey/upcomingSessionDateTime.ts';

type Attempt = {
  status: 'draft' | 'confirmed';
  relevant_date?: string | null;
  created_at: string;
};

export function visibleActivityRows<Action, Entry extends Attempt>(
  rows: { action: Action; attempts: Entry[] }[],
  day: string,
) {
  return rows.flatMap(({ action, attempts }) => {
    const loggedToday = attempts.some(attempt => attempt.status === 'confirmed' &&
      (attempt.relevant_date ?? calendarDateValue(new Date(attempt.created_at))) === day);
    if (loggedToday) return [];
    const latest = attempts.find(attempt => attempt.status === 'draft') ??
      attempts.find(attempt => attempt.status === 'confirmed');
    return [{ action, latest }];
  });
}
