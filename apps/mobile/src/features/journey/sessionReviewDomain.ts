import type { PracticeCandidate } from '../actions/practiceTypes';
import type { RecordRatingCandidate } from '../actions/actionTypes';
import type { ActionReviewConfirmation } from '../actions/actionsApi';
import type { ActivityCandidate } from '../actions/activityTypes';
import type { TodoCandidate } from '../actions/todoTypes';
import type { SessionInsightsReviewRequest } from '../recordings/sessionInsightsReviewTypes';
import type { SessionInsightsResponse } from '../recordings/sessionInsightsTypes';

export function recordMoodCandidates(insights?: SessionInsightsResponse): RecordRatingCandidate[] {
  return (insights?.result.action_candidates ?? [])
    .filter((candidate): candidate is RecordRatingCandidate => candidate.type === 'record_mood');
}

export function activityCandidates(insights?: SessionInsightsResponse): ActivityCandidate[] {
  const first = (insights?.result.action_candidates ?? [])
    .find((candidate): candidate is ActivityCandidate => candidate.type === 'do_enjoyable_or_meaningful_activity');
  return first ? [first] : [];
}

export function reviewableActionCandidates(insights?: SessionInsightsResponse) {
  let hasActivity = false;
  return (insights?.result.action_candidates ?? [])
    .filter((candidate): candidate is RecordRatingCandidate | ActivityCandidate | PracticeCandidate | TodoCandidate => {
      if (candidate.type === 'record_mood' || candidate.type === 'practise_relaxation_breathing' ||
        candidate.type === 'todo') return true;
      if (candidate.type !== 'do_enjoyable_or_meaningful_activity' || hasActivity) return false;
      hasActivity = true;
      return true;
    });
}

export function summaryReviewRequest(insights?: SessionInsightsResponse): SessionInsightsReviewRequest | null {
  if (!insights?.draft_id || insights.result.status !== 'draft') return null;
  const bullets = insights.result.sections.flatMap(section => section.bullets);
  if (!bullets.length || bullets.some(bullet => !bullet.item_id)) return null;
  return {
    draft_id: insights.draft_id,
    source_version: insights.source_version,
    items: bullets.map(bullet => ({
      item_id: bullet.item_id!, disposition: 'retained', displayed_text: bullet.text,
    })),
  };
}

export function isActionResolved(state?: string) {
  return state === 'active' || state === 'linked_existing' || state === 'not_added';
}

export function pendingActions<Candidate extends { id: string }>(candidates: Candidate[],
  states: Record<string, { status: string }>) {
  return candidates.filter(candidate => !isActionResolved(states[candidate.id]?.status));
}

/** What Home says is left to review. The number is left out while the saved decisions are unknown. */
export function reviewRemaining(summaryReviewed: boolean, actionsLeft: number | undefined) {
  if (summaryReviewed) return 'Action review to finish';
  if (actionsLeft === undefined) return 'Summary and actions to review';
  if (!actionsLeft) return 'Summary to review';
  return `Summary and ${actionsLeft} ${actionsLeft === 1 ? 'action' : 'actions'} to review`;
}

export function actionReviewComplete(insights?: SessionInsightsResponse, confirmation?: ActionReviewConfirmation | null) {
  if (!insights || !confirmation || confirmation.draft_id !== insights.draft_id ||
    confirmation.source_version !== insights.source_version) return false;
  const confirmedIds = confirmation.candidate_ids.join('|');
  return confirmedIds === reviewableActionCandidates(insights).map(candidate => candidate.id).join('|') ||
    confirmedIds === insights.result.action_candidates.map(candidate => candidate.id).join('|');
}
