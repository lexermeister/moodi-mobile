import { ActionsApiError, requestJson } from '../actions/actionsApi';
import { parseNextSessionOffer, type NextSessionOffer } from './nextSessionOffer';

const path = (recordingId: string) => `/recordings/${encodeURIComponent(recordingId)}/next-session`;

/** Private to the patient's own session. A server without this feature has nothing to offer. */
export async function getNextSessionOffer(recordingId: string): Promise<NextSessionOffer | null> {
  try {
    return parseNextSessionOffer(await requestJson(path(recordingId), { cache: 'no-store' }));
  } catch (error) {
    if (error instanceof ActionsApiError && error.status === 404) return null;
    throw error;
  }
}

/** Only remembers the answer. The appointment itself is saved with `saveUpcomingSession`. */
export async function answerNextSessionOffer(recordingId: string, draft_id: string, answer: 'confirmed' | 'dismissed') {
  await requestJson(path(recordingId), {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draft_id, answer }),
  });
}
