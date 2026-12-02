import { parseUpcomingSessionSchedule, type UpcomingSessionSchedule } from './upcomingSessionDateTime.ts';

const storageKey = 'moodi.upcoming-session';

export async function loadUpcomingSession() {
  const raw = localStorage.getItem(storageKey);
  return raw === null ? null : parseUpcomingSessionSchedule(raw);
}

export async function saveUpcomingSession(schedule: UpcomingSessionSchedule) {
  localStorage.setItem(storageKey, JSON.stringify(schedule));
}
