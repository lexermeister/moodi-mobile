import { moodiFetch, workspaceApiUrl } from '../demo/workspaceSession';
import { therapistReviewUrl } from './therapistReviewDomain';

export type TherapistReview = {
  status: 'ready' | 'pending' | 'approved' | 'rejected' | 'expired' | 'revoked' | 'changed';
  blocker: 'summary' | 'actions' | 'private_text' | null;
  version: string | null;
  draft_id: string | null;
  summary_revision: number | null;
  link_id: string | null;
  link_active: boolean;
  expires_at: number | null;
};

type SharedLink = { review: TherapistReview; url: string };

function request(recordingId: string, init?: RequestInit) {
  const path = '/api/recordings/' + encodeURIComponent(recordingId) + '/therapist-review';
  return moodiFetch(path, init);
}

export async function getTherapistReview(recordingId: string, signal: AbortSignal): Promise<TherapistReview | null> {
  const response = await request(recordingId, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Couldn’t check the fictional review. Try refreshing.');
  return response.json();
}

async function updateReview(recordingId: string, method: 'POST' | 'DELETE', payload: object) {
  const response = await request(recordingId, {
    method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  if (response.status === 404 || response.status === 409) {
    throw new Error('The review changed. Refresh to continue.');
  }
  if (!response.ok) throw new Error('Couldn’t update the review link. Try again.');
  return response.json();
}

export async function createTherapistLink(recordingId: string, review: TherapistReview): Promise<SharedLink> {
  const result = await updateReview(recordingId, 'POST', { version: review.version, link_id: review.link_id });
  return { review: result.review, url: therapistReviewUrl(result.url, workspaceApiUrl(),
    typeof location === 'undefined' ? undefined : location.origin) };
}

export async function revokeTherapistLink(recordingId: string, linkId: string): Promise<TherapistReview> {
  return updateReview(recordingId, 'DELETE', { link_id: linkId });
}
