import type { ActivitySettings } from './activityTypes';
import type { PracticeSettings } from './practiceTypes';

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

/** The agreed rhythm on one line, for a row under the action's name. */
export function agreedRhythm({ frequency, timing }: Agreed) {
  return [present(frequency), present(timing)].filter(Boolean).join(' · ');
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
