import { isIntervalFacts, type IntervalFacts } from './preSessionFacts.ts';
import { isCalendarDate } from './upcomingSessionDateTime.ts';

export const briefHeadings = {
  last_session: 'Where we left off',
  since_last_session: 'Key insights',
  mood: 'Mood insights',
  carry_forward: 'Further discussion needed',
} as const;
const sectionKeys = Object.keys(briefHeadings);
type BriefSectionKey = keyof typeof briefHeadings;
export type BriefSection = { key: BriefSectionKey; text: string; bullets?: string[]; priority_count?: number };
export type BriefEdits = Partial<Record<BriefSectionKey, string[]>>;
export const MAX_BRIEF_SECTION_POINTS = 20;

export type PreSessionBrief = {
  session_date: string | null;
  period_start: string;
  period_end: string;
  has_interval_records: boolean;
  facts?: IntervalFacts;
  sections: BriefSection[];
  brief_id?: string;
  revision?: number;
  reviewed_sections?: BriefEdits;
};

export function generatedBriefPoints(section: BriefSection): string[] {
  return section.bullets?.length ? section.bullets : [section.text];
}

export const NO_MOOD_INSIGHT = 'There isn’t enough information to summarize mood for this period.';

export function priorityInsightPoints(brief: PreSessionBrief): string[] {
  const section = brief.sections.find(item => item.key === 'since_last_session');
  if (!section) return [];
  const kept = new Set(briefSectionPoints(brief, section));
  // A reviewer can remove or edit any point. Only exact retained priority statements are highlighted.
  return (section.bullets ?? []).slice(0, section.priority_count ?? 0).filter(point => kept.has(point));
}

export function keyInsightPoints(brief: PreSessionBrief): string[] {
  const points = brief.sections.filter(section => section.key === 'since_last_session' || section.key === 'mood')
    .flatMap(section => briefSectionPoints(brief, section))
    .filter(point => point !== NO_MOOD_INSIGHT && !priorityInsightPoints(brief).includes(point));
  return [...new Map(points.map(point => [point.trim().toLowerCase(), point])).values()];
}

export function briefSectionPoints(brief: PreSessionBrief, section: BriefSection): string[] {
  return brief.reviewed_sections?.[section.key] ?? generatedBriefPoints(section);
}

function validEdits(value: unknown): value is BriefEdits {
  return !!value && typeof value === 'object' && !Array.isArray(value) && Object.entries(value).every(([key, points]) =>
    sectionKeys.includes(key) && Array.isArray(points) && points.length <= MAX_BRIEF_SECTION_POINTS &&
    points.every(point => typeof point === 'string' && !!point.trim() && point.length <= 4000));
}

export function isPreSessionBrief(value: unknown): value is PreSessionBrief {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<PreSessionBrief>;
  return (item.session_date === null || isCalendarDate(item.session_date)) &&
    isCalendarDate(item.period_start) && isCalendarDate(item.period_end) && item.period_start <= item.period_end &&
    (item.facts === undefined || isIntervalFacts(item.facts, item.period_start, item.period_end)) &&
    typeof item.has_interval_records === 'boolean' &&
    (item.brief_id === undefined || (typeof item.brief_id === 'string' && /^[a-f0-9]{64}$/.test(item.brief_id))) &&
    (item.revision === undefined || (Number.isInteger(item.revision) && item.revision >= 1)) &&
    (item.reviewed_sections === undefined || validEdits(item.reviewed_sections)) &&
    Array.isArray(item.sections) && item.sections.length === sectionKeys.length &&
    item.sections.every((section, index) =>
      section && section.key === sectionKeys[index] && typeof section.text === 'string' && !!section.text.trim() &&
      (section.priority_count === undefined || (Number.isInteger(section.priority_count) && section.priority_count >= 0 && section.priority_count <= (section.bullets?.length ?? 0))) &&
      (section.bullets === undefined || (Array.isArray(section.bullets) &&
        section.bullets.every(point => typeof point === 'string' && !!point.trim()))));
}
