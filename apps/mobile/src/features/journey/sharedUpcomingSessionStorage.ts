import { ActionsApiError, loadSessionAppointment, storeSessionAppointment } from '../actions/actionsApi';
import { loadUpcomingSession as loadLegacySession, saveUpcomingSession as saveLegacySession } from './upcomingSessionStorage';
import { sameAppointment, type UpcomingSessionDraft, type UpcomingSessionSchedule } from './upcomingSessionDateTime';

/** The appointment is no longer the one that was shown. Nothing was saved. */
export class AppointmentChangedError extends Error {}

export async function loadUpcomingSession() {
  return (await loadSessionAppointment()) ?? loadLegacySession();
}

export async function saveUpcomingSession(schedule: UpcomingSessionSchedule) {
  if (!await storeSessionAppointment(schedule)) await saveLegacySession(schedule);
}

/** Saves only if the appointment is still the one that was shown. The server checks again as it saves. */
export async function replaceUpcomingSession(schedule: UpcomingSessionSchedule, shown: UpcomingSessionDraft | null) {
  const stored = await loadSessionAppointment();
  if (!sameAppointment(stored ?? await loadLegacySession(), shown)) throw new AppointmentChangedError();
  try {
    if (!await storeSessionAppointment(schedule, stored)) await saveLegacySession(schedule);
  } catch (error) {
    if (error instanceof ActionsApiError && error.status === 409) throw new AppointmentChangedError();
    throw error;
  }
}
