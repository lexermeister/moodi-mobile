import type { RatingAction } from './actionTypes';
import type { ActivityAction, ActivitySettings } from './activityTypes';
import type { ActionSchedule } from './actionSchedule';
import { practiceTitle } from './practiceFlowDomain.ts';
import type { PracticeAction, PracticeSettings } from './practiceTypes';
import { suggestsSchedule, type SuggestedSchedule } from './repeatSchedule.ts';
import { todoTitle, type TodoAction } from './todoTypes.ts';

// One name and one set of agreed facts per action, wherever it appears.
export type AgreedDetail = readonly [label: string, value: string];
type Agreed = { frequency: string | null; timing: string | null };

function present(value: string | null | undefined) {
  const text = value?.trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : null;
}
function details(rows: [string, string | null][]): AgreedDetail[] {
  return rows.flatMap(([label, value]) => value ? [[label, value] as const] : []);
}

export type TaskLine = { bullet: boolean; label: string | null; text: string };

/** Splits saved task text into lines. "• Before: Note it" becomes a bullet with "Before" as its label. */
export function taskLines(task: string): TaskLine[] {
  return task.split(/\r?\n/).flatMap(line => {
    const [, marker, text] = /^\s*([•-](?=\s|$))?\s*(.*?)\s*$/.exec(line) ?? [];
    if (!text) return [];
    const labelled = marker ? /^([^:]{1,30}):\s+(.+)$/.exec(text) : null;
    return [{ bullet: Boolean(marker), label: labelled?.[1] ?? null, text: labelled?.[2] ?? text }];
  });
}

export function activityTitle({ agreed_activity }: Pick<ActivitySettings, 'agreed_activity'>) {
  return present(agreed_activity) ?? 'Do an enjoyable or meaningful activity';
}

/** The icon and row each type of action uses. */
export const actionKinds = {
  record_mood: 'mood', do_enjoyable_or_meaningful_activity: 'activity', practise_relaxation_breathing: 'practice', todo: 'todo',
} as const;

export function actionTitle(action: RatingAction | ActivityAction | PracticeAction | TodoAction) {
  switch (action.type) {
    case 'record_mood': return 'Record mood';
    case 'practise_relaxation_breathing': return practiceTitle(action.settings);
    case 'todo': return todoTitle(action.title, action.settings.exact_task);
    default: return activityTitle(action.settings);
  }
}

/** The agreed rhythm on one line, for a row under the action's name. */
export function agreedRhythm({ frequency, timing }: Agreed) {
  return [present(frequency), present(timing)].filter(Boolean).join(' · ');
}

// A suggested schedule already says when. Older summaries have none, so keep the wording a schedule may miss.
export function agreedScheduleDetails(candidate: { exact_task: string; frequency?: string | null; timing?: string | null;
  suggested_schedule?: SuggestedSchedule | null },
schedule: Pick<ActionSchedule, 'date' | 'time' | 'repeat'>): AgreedDetail[] {
  if (suggestsSchedule(candidate.suggested_schedule)) return [];
  const normalize = (value: string) => value.trim().toLowerCase().replace(/[.!?]$/, '');
  const task = normalize(candidate.exact_task);
  const frequency = candidate.frequency?.trim();
  const timing = candidate.timing?.trim();
  const simpleCadence = frequency && /^(?:once|one[- ]off|daily|weekdays|weekly|(?:once )?(?:each|every) (?:day|weekday|week)|once a (?:day|week)|on weekdays)$/i.test(frequency);
  const simpleDate = timing && schedule.date && /^\d{4}-\d{2}-\d{2}$/.test(timing);
  const simpleTime = timing && schedule.time && /^(?:at )?(?:(?:1[0-2]|0?[1-9])(?::[0-5]\d)?\s*(?:am|pm)|(?:[01]\d|2[0-3]):[0-5]\d)$/i.test(timing);
  return details([
    ['Agreed frequency', frequency && !task.includes(normalize(frequency)) &&
      !(simpleCadence && (schedule.repeat || /^(once|one[- ]off)$/i.test(frequency))) ? present(frequency) : null],
    ['Agreed timing', timing && !task.includes(normalize(timing)) && !simpleDate && !simpleTime ? present(timing) : null],
  ]);
}

export function activityDetails(settings: Pick<ActivitySettings, 'frequency' | 'timing' | 'reference_period'>) {
  return details([
    ['Frequency', present(settings.frequency)], ['When', present(settings.timing)],
    ['Period', present(settings.reference_period)],
  ]);
}

export function practiceDetails(settings: Pick<PracticeSettings,
  'technique' | 'duration_minutes' | 'repetitions' | 'limits' | 'timing'> & { frequency: string | null }) {
  return details([
    ['Practice', present(settings.technique)],
    ['Duration', settings.duration_minutes === null ? null : `${settings.duration_minutes} min`],
    ['Repetitions', present(settings.repetitions)], ['Limits', present(settings.limits)],
    ['Frequency', present(settings.frequency)], ['When', present(settings.timing)],
  ]);
}
