import { isCalendarDate } from './upcomingSessionDateTime';

export const briefHeadings = {
  last_session: 'Where we left off',
  since_last_session: 'What happened since',
  mood: 'Mood between sessions',
  carry_forward: 'To carry into this session',
} as const;
const sectionKeys = Object.keys(briefHeadings);

export type PreSessionBrief = {
  session_date: string | null;
  period_start: string;
  period_end: string;
  has_interval_records: boolean;
  sections: { key: keyof typeof briefHeadings; text: string; bullets?: string[] }[];
};

export function isPreSessionBrief(value: unknown): value is PreSessionBrief {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<PreSessionBrief>;
  return (item.session_date === null || isCalendarDate(item.session_date)) &&
    isCalendarDate(item.period_start) && isCalendarDate(item.period_end) &&
    typeof item.has_interval_records === 'boolean' &&
    Array.isArray(item.sections) && item.sections.length === sectionKeys.length &&
    item.sections.every((section, index) =>
      section && section.key === sectionKeys[index] && typeof section.text === 'string' && !!section.text.trim() &&
      (section.bullets === undefined || (Array.isArray(section.bullets) &&
        section.bullets.every(point => typeof point === 'string' && !!point.trim()))));
}
