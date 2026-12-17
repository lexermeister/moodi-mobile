import { privateHistory, savePrivateHistory } from '../demo/privateHistory.ts';
import { isPrivateSession, workspaceStorageKey } from '../demo/workspaceSession.ts';
import { parseUpcomingSessionSchedule, type UpcomingSessionSchedule } from './upcomingSessionDateTime.ts';

const storageKey = 'moodi.upcoming-session';

export async function loadUpcomingSession() {
  if (isPrivateSession()) {
    const value = await (await privateHistory('/schedule')).json();
    return value === null ? null : parseUpcomingSessionSchedule(JSON.stringify(value));
  }
  const raw = localStorage.getItem(workspaceStorageKey(storageKey));
  return raw === null ? null : parseUpcomingSessionSchedule(raw);
}

export async function saveUpcomingSession(schedule: UpcomingSessionSchedule) {
  if (isPrivateSession()) return savePrivateHistory('/schedule', schedule);
  localStorage.setItem(workspaceStorageKey(storageKey), JSON.stringify(schedule));
}
