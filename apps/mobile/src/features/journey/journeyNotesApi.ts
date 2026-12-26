import { ActionsApiError, requestJson } from '../actions/actionsApi';
import { isJourneyNote, readJourneyNotes, type JourneyNote, type JourneyNoteValues } from './journeyNotes';

const path = (id: string) => `/journey-notes/${encodeURIComponent(id)}`;

export async function listJourneyNotes(): Promise<JourneyNote[]> {
  const notes = readJourneyNotes(await requestJson('/journey-notes'));
  if (!notes) throw new ActionsApiError('The Moodi backend returned invalid notes.');
  return notes;
}

export async function updateJourneyNote(note: JourneyNote, values: Partial<JourneyNoteValues>): Promise<JourneyNote> {
  const { text, feeling, for_session, revision } = note;
  const saved = await requestJson(path(note.id), {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, feeling, for_session, ...values, expected_revision: revision }),
  });
  if (!isJourneyNote(saved)) throw new ActionsApiError('The Moodi backend returned an invalid note.');
  return saved;
}

export async function deleteJourneyNote(id: string): Promise<void> {
  try {
    await requestJson(path(id), { method: 'DELETE' });
  } catch (error) {
    // It was already deleted, perhaps by an attempt whose answer was lost.
    if (!(error instanceof ActionsApiError && error.status === 404)) throw error;
  }
}

export function noteErrorMessage(error: unknown, fallback: string) {
  const status = error instanceof ActionsApiError ? error.status : undefined;
  if (status === 409) return 'This note changed somewhere else. Close it and open it again.';
  return status === 404 ? 'This note was deleted somewhere else.' : fallback;
}
