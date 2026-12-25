import type { RecordingMetadata } from '../recordings/recordingStorage';
import { currentSavedSummary } from '../recordings/sessionInsightsReviewTypes.ts';
import { isProcessing } from './sessionPresentation.ts';
import type { TherapistReview } from './therapistReviewApi';

const stages = {
  saved: { label: 'Saved', tone: 'neutral' },
  processing: { label: 'Processing', tone: 'active' },
  failed: { label: 'Needs retry', tone: 'error' },
  limited: { label: 'Limited summary', tone: 'neutral' },
  draft: { label: 'Summary draft', tone: 'active' },
  reviewed: { label: 'Summary reviewed', tone: 'neutral' },
  actions: { label: 'Actions pending', tone: 'active' },
  ready: { label: 'Actions ready', tone: 'neutral' },
  pending: { label: 'Awaiting review', tone: 'active' },
  approved: { label: 'Therapist approved', tone: 'success' },
  rejected: { label: 'Therapist rejected', tone: 'error' },
  expired: { label: 'Review link expired', tone: 'neutral' },
  revoked: { label: 'Review link revoked', tone: 'neutral' },
  changed: { label: 'New review needed', tone: 'active' },
} as const;

export type SessionStage = (typeof stages)[keyof typeof stages];

export function matchesReviewedSnapshot(recording: RecordingMetadata, review?: TherapistReview | null) {
  const summary = currentSavedSummary(recording);
  return Boolean(recording.demoCase && summary?.status === 'reviewed' && review?.version && !review.blocker &&
    review.draft_id === summary.draft_id && review.summary_revision === (summary.revision ?? 1));
}

export function sessionStage(recording: RecordingMetadata, {
  review, needsReview,
}: { review?: TherapistReview | null; needsReview?: boolean | null } = {}): SessionStage {
  if (isProcessing(recording) || recording.processingStatus === 'local') return stages.processing;
  if (recording.processingStatus === 'failed') return stages.failed;
  const summary = currentSavedSummary(recording);
  const insightStatus = recording.sessionInsights?.result?.status;
  if (insightStatus === 'insufficient_source') return stages.limited;
  if (summary?.status !== 'reviewed') return insightStatus === 'draft' ? stages.draft : stages.saved;
  if (review && matchesReviewedSnapshot(recording, review)) return stages[review.status];
  if (review?.status === 'changed' && review.blocker !== 'actions') return stages.changed;
  if (needsReview === true || review?.blocker === 'actions') return stages.actions;
  if (needsReview === false) return stages.ready;
  return stages.reviewed;
}
