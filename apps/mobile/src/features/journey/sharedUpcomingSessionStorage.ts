import { loadSessionAppointment, storeSessionAppointment } from '../actions/actionsApi';
import { loadUpcomingSession as loadLegacySession, saveUpcomingSession as saveLegacySession } from './upcomingSessionStorage';
import type { UpcomingSessionSchedule } from './upcomingSessionDateTime';

export async function loadUpcomingSession() {
  return (await loadSessionAppointment()) ?? loadLegacySession();
}

export async function saveUpcomingSession(schedule: UpcomingSessionSchedule) {
  if (!await storeSessionAppointment(schedule)) await saveLegacySession(schedule);
}
