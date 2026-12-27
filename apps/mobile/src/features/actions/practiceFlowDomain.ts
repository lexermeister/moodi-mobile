import type { BreathResult } from './boxBreathing';
import type { PracticeAttempt, PracticeAttemptData, PracticeCandidate, PracticeSettings, PracticeStep } from './practiceTypes';
import { outcomeLabels } from './activityFlowDomain.ts';
import { appNow } from '../demo/appClock.ts';

export function practiceSettings(candidate: PracticeCandidate): PracticeSettings {
  return { exact_task: candidate.exact_task, technique: candidate.technique, resource_url: candidate.resource_url,
    duration_minutes: candidate.duration_minutes, repetitions: candidate.repetitions, limits: candidate.limits,
    frequency: candidate.frequency ?? 'Every day', timing: candidate.timing, reminder_time: null, reminder_time_zone: null };
}
export function practiceTitle(settings: Pick<PracticeSettings, 'exact_task' | 'technique'>): string {
  return /breath/i.test(`${settings.exact_task} ${settings.technique ?? ''}`) ? 'Practice breathing' : 'Practice relaxation';
}
export function isBreathing(settings: Pick<PracticeSettings, 'exact_task' | 'technique'>): boolean {
  return practiceTitle(settings) === 'Practice breathing';
}
/** An open breathing draft always follows the exercise, so what is left is the check-in. */
export function practiceDraftLabel(settings: Pick<PracticeSettings, 'exact_task' | 'technique'>): string {
  return isBreathing(settings) ? 'Finish check-in' : 'Resume practice';
}
/** The same practice as something that happened, for Journey. */
export function practiceEntryTitle(settings?: Pick<PracticeSettings, 'exact_task' | 'technique'>): string {
  if (!settings) return 'Relaxation or breathing practice';
  return practiceTitle(settings) === 'Practice breathing' ? 'Breathing practice' : 'Relaxation practice';
}
export function parsePracticeMinutes(text: string): number | null | undefined {
  if (!text.trim()) return null;
  if (!/^\d+(?:\.\d+)?$/.test(text.trim())) return undefined;
  const value = Number(text);
  return Number.isFinite(value) ? value : undefined;
}
export function timerSeconds(elapsed: number, startedAt: number | null, now: number): number {
  return elapsed + (startedAt === null ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000)));
}
export function practiceDateLabel(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}
export function practiceTimeLabel(timestamp: string): string | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'Morning';
  if (hour >= 12 && hour < 17) return 'Midday';
  if (hour >= 17 && hour < 21) return 'Evening';
  return 'Before Sleep';
}
export function practiceLogTime(attempt: Pick<PracticeAttempt, 'history' | 'updated_at'>): string {
  return attempt.history.find(version => version.status === 'confirmed')?.saved_at ?? attempt.updated_at;
}
/** Counted time, in full: “25 sec”, “2 min”, “2 min 05 sec”. */
export function measuredLabel(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (!minutes) return `${rest} sec`;
  return rest ? `${minutes} min ${String(rest).padStart(2, '0')} sec` : `${minutes} min`;
}
// Saved minutes are the timer's own time rounded, by up to half a minute. Anything further was changed by the person.
const ROUNDING_SECONDS = 30;
/**
 * One length for a practice: what the timer counted, or the minutes reported without it. Minutes the person really
 * changed lead, and `timer` then keeps the counted time beside them. A skipped practice never takes the timer's time.
 */
export function practiceDuration({ outcome, actual_minutes: minutes, timer_used: used, timer_elapsed_seconds: seconds = 0 }:
  Pick<PracticeAttemptData, 'outcome' | 'actual_minutes'> & Partial<Pick<PracticeAttemptData, 'timer_used' | 'timer_elapsed_seconds'>>) {
  const measured = used && seconds > 0 ? measuredLabel(seconds) : null;
  const reported = minutes !== null && (!measured || Math.abs(minutes * 60 - seconds) > ROUNDING_SECONDS) ? `${minutes} min` : null;
  const skipped = outcome === 'skipped';
  return { length: reported ?? (skipped ? null : measured), timer: reported || skipped ? measured : null };
}
/**
 * A practice stores tension, from 0 fully relaxed to 10 extremely tense. People give and read the opposite, from 0 very
 * tense to 10 very relaxed, so a higher score is better, as it is for mood. This turns either one into the other.
 */
export function flipTension(rating: number | null): number | null {
  return rating === null ? null : 10 - rating;
}
/** What the saved entry and the review both say about a practice. The ratings are how relaxed the person felt. */
export function practiceSummary(data: Pick<PracticeAttemptData, 'relevant_date' | 'outcome' | 'actual_minutes' |
  'tension_before' | 'tension_after' | 'before_rating_retrospective' | 'notes' | 'timer_used' | 'timer_elapsed_seconds'>) {
  const { length, timer } = practiceDuration(data);
  const rating = (label: 'Before' | 'After', tension: number | null, recalled: boolean) => {
    const value = flipTension(tension);
    return { label, value, caption: recalled ? 'Recalled' : null,
      spoken: `${label}, ${value === null ? 'not rated' : `relaxed ${value} out of 10`}${recalled ? ', recalled afterward' : ''}` };
  };
  return {
    date: practiceDateLabel(data.relevant_date),
    result: [data.outcome ? outcomeLabels[data.outcome] : 'Not reported', length].filter(Boolean).join(' · '),
    timer: timer && `Timer: ${timer}`,
    feeling: [rating('Before', data.tension_before, data.before_rating_retrospective && data.tension_before !== null),
      rating('After', data.tension_after, false)],
    notes: data.notes?.trim() || null,
  };
}
export function newPracticeData(now = appNow()): PracticeAttemptData {
  const date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return { status: 'draft', relevant_date: date, outcome: null, actual_minutes: null,
    tension_before: null, tension_after: null, before_rating_retrospective: true, notes: null,
    timer_elapsed_seconds: 0, timer_used: false, timer_pause_count: 0, current_step: 'choice' };
}

/** Asked in the moment, in the same words on both screens. `afterward` is for a draft that was left and opened again. */
export const feelingQuestions = { before: 'Before we start, how do you feel?', now: 'How do you feel now?', afterward: 'How did you feel afterward?' } as const;
type TensionRatings = Pick<PracticeAttemptData, 'tension_before' | 'tension_after'>;
/** A breath Moodi just guided, ready to check. `before` was rated as it began, or is null when that was skipped. */
export function breathedData(data: PracticeAttemptData, { outcome, minutes, seconds }: BreathResult, before: number | null): PracticeAttemptData {
  return { ...data, outcome, actual_minutes: minutes, timer_used: true, timer_elapsed_seconds: seconds, timer_pause_count: 0,
    tension_before: before, tension_after: null, before_rating_retrospective: before === null, current_step: 'tension' };
}
/**
 * Moodi guided this breath, so before was asked in its own time and only after is left. Any other practice is
 * remembered, and so is a correction: both ratings are then asked together, as looking back.
 */
export function ratesAfterOnly(data: PracticeAttemptData, breathing: boolean): boolean {
  return breathing && data.status === 'draft' && data.timer_used && (data.tension_before === null || !data.before_rating_retrospective);
}
/** What is asked once a practice is over, in order. After a guided breath the feeling comes first, while it is there. */
export function practiceSteps(data: PracticeAttemptData, breathing: boolean): PracticeStep[] {
  if (ratesAfterOnly(data, breathing)) return ['tension', 'outcome', 'notes', 'review'];
  const nothingToRate = data.outcome === 'skipped' && data.tension_before === null && data.tension_after === null;
  return nothingToRate ? ['outcome', 'notes', 'review'] : ['outcome', 'tension', 'notes', 'review'];
}
/** Ratings given afterward. One from before the practice keeps that standing only while it is as `stored`. */
export function rateTension(data: PracticeAttemptData, ratings: Partial<TensionRatings>, stored: PracticeAttemptData | null): PracticeAttemptData {
  const next = { ...data, ...ratings };
  if (ratings.tension_before === undefined) return next;
  const asGiven = stored !== null && !stored.before_rating_retrospective && ratings.tension_before !== null &&
    ratings.tension_before === stored.tension_before;
  return { ...next, before_rating_retrospective: !asGiven };
}

export function cleanPracticeData(data: PracticeAttemptData): PracticeAttemptData {
  const fields = Object.keys(newPracticeData()) as (keyof PracticeAttemptData)[];
  return Object.fromEntries(fields.map(key => [key, data[key]])) as PracticeAttemptData;
}

// Keeps background draft saves and explicit confirmation in order, including lost responses.
export class PracticeAttemptWriter {
  private tail: Promise<unknown> = Promise.resolve();
  private revision: number;
  private uncertain: PracticeAttemptData | null = null;
  private api: {
    save: (data: PracticeAttemptData, revision: number) => Promise<import('./practiceTypes').PracticeAttempt>;
    load: () => Promise<import('./practiceTypes').PracticeAttempt | undefined>;
  };
  constructor(api: PracticeAttemptWriter['api'], revision = 0) { this.api = api; this.revision = revision; }
  write(values: PracticeAttemptData) {
    const data = cleanPracticeData(values);
    const matches = (entry: PracticeAttemptData, expected: PracticeAttemptData) =>
      JSON.stringify(cleanPracticeData(entry)) === JSON.stringify(expected);
    const work = async () => {
      if (this.uncertain) {
        const stored = await this.api.load();
        if (stored && matches(stored, this.uncertain)) this.revision = stored.revision;
        else if (stored && stored.revision !== this.revision) throw new Error('This practice changed. Reopen it before saving your correction.');
        this.uncertain = null;
      }
      try {
        const saved = await this.api.save(data, this.revision);
        this.revision = saved.revision; return saved;
      } catch (error) {
        this.uncertain = data;
        const stored = await this.api.load().catch(() => undefined);
        if (!stored || !matches(stored, data)) throw error;
        this.revision = stored.revision; this.uncertain = null; return stored;
      }
    };
    const result = this.tail.then(work, work);
    this.tail = result.catch(() => undefined);
    return result;
  }
}
