import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { getActionReviewConfirmation, type ActionReviewConfirmation } from '../actions/actionsApi';
import { useActionPlanVersion } from '../actions/useFocusedActionData';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { hasReviewedSummary } from '../recordings/sessionInsightsReviewTypes';
import { isProcessing } from './sessionPresentation';
import { actionReviewComplete, reviewableActionCandidates, summaryReviewRequest } from './sessionReviewDomain';

function needsReview(recording: RecordingMetadata | undefined, confirmation: ActionReviewConfirmation | null | undefined): boolean | null {
  if (!recording || isProcessing(recording) || recording.processingStatus === 'failed') return false;
  const insights = recording.sessionInsights;
  if (!summaryReviewRequest(insights)) return false;
  if (!hasReviewedSummary(recording)) return true;
  if (!reviewableActionCandidates(insights).length) return false;
  if (confirmation === undefined) return null;
  return !actionReviewComplete(insights, confirmation);
}

export function useSessionReviewStatus(recording: RecordingMetadata | undefined, refreshKey?: number) {
  const insights = recording?.sessionInsights;
  const summaryReviewed = hasReviewedSummary(recording);
  const needsConfirmation = Boolean(recording && summaryReviewed && reviewableActionCandidates(insights).length && summaryReviewRequest(insights));
  const recordingId = recording?.backendRecordingId;
  const planVersion = useActionPlanVersion();
  const key = [recordingId, insights?.draft_id, insights?.source_version, refreshKey, planVersion].join(':');
  const [checked, setChecked] = useState<{ key: string; confirmation: ActionReviewConfirmation | null } | null>(null);
  const [retry, setRetry] = useState(0);
  const [failure, setFailure] = useState<{ key: string; retry: number } | null>(null);

  useFocusEffect(useCallback(() => {
    if (!needsConfirmation || !recordingId) return;
    let active = true;
    setFailure(null);
    void getActionReviewConfirmation(recordingId, { reuseRecent: refreshKey === undefined }).then(confirmation => {
      if (active) setChecked({ key, confirmation });
    }).catch(() => { if (active) setFailure({ key, retry }); });
    return () => { active = false; };
  }, [key, needsConfirmation, recordingId, refreshKey, retry]));

  const error = needsConfirmation && failure?.key === key && failure.retry === retry && checked?.key !== key;
  const confirmation = checked?.key === key && !error ? checked.confirmation : undefined;
  return { needsReview: needsReview(recording, confirmation), error,
    retry: () => setRetry(value => value + 1) };
}
