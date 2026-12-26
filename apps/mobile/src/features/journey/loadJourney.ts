import { loadRecordedActions } from '../actions/loadRecordedActions';
import { listJourneyNotes } from './journeyNotesApi';

/** Recorded actions and notes together. One failing to load does not hide the other. */
export async function loadJourney() {
  const [recorded, notes] = await Promise.all([loadRecordedActions(), listJourneyNotes().catch(() => null)]);
  return { ...recorded, notes: notes ?? [], incomplete: recorded.incomplete || notes === null };
}
