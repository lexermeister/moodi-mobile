import { isCalendarDate } from './upcomingSessionDateTime.ts';

export const metricNames = {
  mood: 'Whole-day mood', energy: 'Energy', sleep_quality: 'Sleep quality', motivation: 'Motivation',
} as const;
export const outcomeNames = {
  completed: 'Completed', partly_completed: 'Partially completed', stopped_early: 'Stopped early', skipped: 'Skipped',
} as const;
const actionKinds = ['record_mood', 'do_enjoyable_or_meaningful_activity', 'practise_relaxation_breathing', 'todo'] as const;
const schedules = ['recorded', 'unscheduled', 'unknown'] as const;

type Metric = keyof typeof metricNames;
type Outcome = keyof typeof outcomeNames;

export type Rating = { day: string; value: number };
export type MetricSeries = { metric: Metric; number: number; ratings: Rating[]; rated_days: number; low: number; high: number };
export type ActionFacts = {
  kind: typeof actionKinds[number];
  title: string;
  schedule: typeof schedules[number];
  in_progress: boolean;
  records: { day: string; outcome: Outcome; reported_date_only: boolean; note?: string }[];
};
export type IntervalFacts = {
  time_zone: string;
  eligible_days: number;
  partial_first_day: boolean;
  metrics: MetricSeries[];
  actions: ActionFacts[];
};

const dayMs = 86_400_000;
const dateLabel = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
export const reportDayLabel = (day: string) => dateLabel.format(new Date(day));
const daysBetween = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / dayMs);

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const isScore = (value: unknown): value is number => isCount(value) && value <= 10;
const isMetric = (value: unknown): value is Metric => typeof value === 'string' && Object.hasOwn(metricNames, value);
const isOutcome = (value: unknown): value is Outcome => typeof value === 'string' && Object.hasOwn(outcomeNames, value);

export function isIntervalFacts(value: unknown, start: string, end: string): value is IntervalFacts {
  if (!value || typeof value !== 'object') return false;
  const facts = value as Partial<IntervalFacts>;
  const inRange = (day: unknown): day is string => isCalendarDate(day) && day >= start && day <= end;
  return typeof facts.time_zone === 'string' && typeof facts.partial_first_day === 'boolean' &&
    isCount(facts.eligible_days) && (facts.eligible_days === 0 || facts.eligible_days === daysBetween(start, end) + 1) &&
    Array.isArray(facts.metrics) && facts.metrics.every(series => series && isMetric(series.metric) &&
      isCount(series.number) && series.number > 0 && isScore(series.low) && isScore(series.high) &&
      series.low <= series.high && isCount(series.rated_days) && series.rated_days > 0 &&
      series.rated_days <= facts.eligible_days! && Array.isArray(series.ratings) &&
      series.ratings.length === series.rated_days && series.ratings.every((rating: Rating, index: number) =>
        rating && inRange(rating.day) && isScore(rating.value) && rating.value >= series.low &&
        rating.value <= series.high && (index === 0 || rating.day > series.ratings[index - 1].day))) &&
    Array.isArray(facts.actions) && facts.actions.every(action => action && actionKinds.includes(action.kind) &&
      typeof action.title === 'string' && schedules.includes(action.schedule) && typeof action.in_progress === 'boolean' &&
      Array.isArray(action.records) && action.records.every((record: ActionFacts['records'][number]) =>
        record && inRange(record.day) && isOutcome(record.outcome) && typeof record.reported_date_only === 'boolean' &&
        (record.note === undefined || typeof record.note === 'string')));
}

/** Why the count of days is not full. A report is often made in the morning, before that day's check-in. */
export function coverageNotes(facts: IntervalFacts, end: string) {
  if (!facts.metrics.length) return [];
  const ratedLastDay = facts.metrics.some(series => series.ratings.some(rating => rating.day === end));
  const daysBefore = facts.eligible_days - (ratedLastDay ? 0 : 1);
  return [
    ...facts.metrics.some(series => series.rated_days < daysBefore) ? ['Gaps show days without a saved rating.'] : [],
    ...ratedLastDay ? [] : [`${reportDayLabel(end)} is the day of this report. It has no rating.`],
  ];
}

export function outcomeCounts(action: ActionFacts) {
  return (Object.keys(outcomeNames) as Outcome[]).flatMap(outcome => {
    const count = action.records.filter(record => record.outcome === outcome).length;
    return count ? [{ outcome, count }] : [];
  });
}

export function plotRatings(ratings: Rating[], start: string, end: string) {
  const span = daysBetween(start, end);
  return ratings.map((rating, index) => ({
    x: span ? daysBetween(start, rating.day) / span : 0.5,
    y: 1 - rating.value / 10,
    connected: index > 0 && daysBetween(ratings[index - 1].day, rating.day) === 1,
  }));
}

export function ratingDetails(ratings: Rating[], start: string, end: string) {
  const rows: { label: string; value: number | null }[] = [];
  let next = Date.parse(start);
  const last = Date.parse(end);
  function gap(from: number, to: number) {
    if (from > to) return;
    const label = from === to ? dateLabel.format(from) : `${dateLabel.format(from)} – ${dateLabel.format(to)}`;
    rows.push({ label, value: null });
  }
  for (const rating of ratings) {
    const timestamp = Date.parse(rating.day);
    gap(next, timestamp - dayMs);
    rows.push({ label: dateLabel.format(timestamp), value: rating.value });
    next = timestamp + dayMs;
  }
  gap(next, last);
  return rows;
}
