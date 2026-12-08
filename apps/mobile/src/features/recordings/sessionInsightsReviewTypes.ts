import type { InsightSection } from './sessionInsightsTypes';
import type { RecordingMetadata } from './recordingMetadata';

export type ReviewDisposition = 'retained' | 'edited' | 'removed' | 'added';
export type ReviewProvenance = 'source_backed' | 'client_edited';

export type InsightReviewItemRequest = {
  item_id: string;
  disposition: ReviewDisposition;
  displayed_text: string | null;
  section_key?: InsightSection['key'];
};

export type SessionInsightsReviewRequest = {
  draft_id: string;
  source_version: string;
  items: InsightReviewItemRequest[];
  operation?: 'edit' | 'mark_reviewed';
  expected_revision?: number;
};

export type ReviewedInsightItem = InsightReviewItemRequest & {
  original_text: string | null;
  provenance: ReviewProvenance;
};

export type ReviewedInsightSection = {
  key: InsightSection['key'];
  heading: string;
  items: ReviewedInsightItem[];
};

export type SessionInsightsReviewResponse = {
  recording_id: string;
  draft_id: string;
  source_version: string;
  status: 'draft' | 'reviewed';
  reviewed_at: string | null;
  revision?: number;
  sections: ReviewedInsightSection[];
};

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object';
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === 'string';
}

function isReviewedItem(value: unknown): value is ReviewedInsightItem {
  if (!isObject(value)) return false;
  return (
    typeof value.item_id === 'string' &&
    ['retained', 'edited', 'removed', 'added'].includes(value.disposition as string) &&
    isNullableString(value.displayed_text) &&
    (value.disposition === 'added' ? value.original_text === null : typeof value.original_text === 'string') &&
    ['source_backed', 'client_edited'].includes(value.provenance as string)
  );
}

function isReviewedSection(value: unknown): value is ReviewedInsightSection {
  if (!isObject(value)) return false;
  const sectionKeys = [
    'today_focus',
    'key_takeaways',
    'explored_practised',
    'agreements',
    'additional_topics',
    'next_time',
  ];
  return (
    typeof value.key === 'string' &&
    sectionKeys.includes(value.key) &&
    typeof value.heading === 'string' &&
    Array.isArray(value.items) &&
    value.items.every(isReviewedItem)
  );
}

export function isSessionInsightsReviewResponse(
  value: unknown,
): value is SessionInsightsReviewResponse {
  if (!isObject(value)) return false;
  return (
    typeof value.recording_id === 'string' &&
    typeof value.draft_id === 'string' &&
    typeof value.source_version === 'string' &&
    ((value.status === 'reviewed' && typeof value.reviewed_at === 'string') ||
      (value.status === 'draft' && value.reviewed_at === null)) &&
    (value.revision === undefined || (typeof value.revision === 'number' &&
      Number.isSafeInteger(value.revision) && value.revision >= 1)) &&
    Array.isArray(value.sections) &&
    value.sections.every(isReviewedSection)
  );
}

export function currentSavedSummary(recording?: RecordingMetadata): SessionInsightsReviewResponse | undefined {
  const summary = recording?.sessionInsightsReview;
  return summary && summary.draft_id === recording?.sessionInsights?.draft_id &&
    summary.source_version === recording?.sessionInsights?.source_version ? summary : undefined;
}

export function hasReviewedSummary(recording?: RecordingMetadata) {
  return currentSavedSummary(recording)?.status === 'reviewed';
}

export function currentReviewItems(summary: SessionInsightsReviewResponse): InsightReviewItemRequest[] {
  return summary.sections.flatMap(section => section.items.map(item => ({
    item_id: item.item_id,
    disposition: item.disposition,
    displayed_text: item.displayed_text,
    ...(item.disposition === 'added' ? { section_key: section.key } : {}),
  })));
}
