import { workspaceStorageKey } from '../demo/workspaceSession.ts';
import { parseUpcomingSessionSchedule, type UpcomingSessionSchedule } from './upcomingSessionDateTime.ts';

const storageKey = 'moodi.upcoming-session';

export async function loadUpcomingSession() {
  const raw = localStorage.getItem(workspaceStorageKey(storageKey));
  return raw === null ? null : parseUpcomingSessionSchedule(raw);
}

export async function saveUpcomingSession(schedule: UpcomingSessionSchedule) {
  localStorage.setItem(workspaceStorageKey(storageKey), JSON.stringify(schedule));
}
