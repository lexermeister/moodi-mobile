import type { ActionSchedule } from '../actions/actionSchedule';
import {
  getActivityCandidateResolution, getPracticeCandidateResolution, getRatingCandidateResolution, getTodoCandidateResolution,
} from '../actions/actionsApi';
import type { RecordMoodSessionState } from '../actions/RecordMoodSetupCard';
import { isMoodActionEditable } from '../actions/moodSchedule';
import { todoTitle } from '../actions/todoTypes';
import type { reviewableActionCandidates } from './sessionReviewDomain';

export type Candidate = ReturnType<typeof reviewableActionCandidates>[number];
export type ActionState = RecordMoodSessionState;
/** `locked` is a saved mood check-in that can no longer be changed, because it was replaced, paused or has ended. */
export type ActionReview = { status: ActionState; approvedTitle?: string; schedule?: ActionSchedule; locked?: boolean };

/** What was decided about a suggested action, if anything. */
export async function loadActionReview(recordingId: string, candidate: Candidate): Promise<ActionReview> {
  const result = await (candidate.type === 'record_mood' ? getRatingCandidateResolution(recordingId, candidate.id) :
    candidate.type === 'practise_relaxation_breathing' ? getPracticeCandidateResolution(recordingId, candidate.id) :
    candidate.type === 'todo' ? getTodoCandidateResolution(recordingId, candidate.id) :
      getActivityCandidateResolution(recordingId, candidate.id));
  return {
    status: result.status === 'activated' ? 'active' : result.status === 'rejected' ? 'not_added' : result.status,
    approvedTitle: result.action?.type === 'todo' ?
      todoTitle(result.action.title, result.action.settings.exact_task) : undefined,
    schedule: result.action?.schedule,
    locked: result.action?.type === 'record_mood' && !isMoodActionEditable(result.action),
  };
}
