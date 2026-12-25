import type { MoodReminder } from '../actions/moodReminderDomain.ts';
import { localMoodDate } from '../actions/moodPreparationDomain.ts';

export type ReminderFeed = { enabled: boolean; reminders: MoodReminder[] };
export type Dismissals = Record<string, number>;

export const dismissalStorageKey = 'moodi.reminder-dismissals.v1';
export const dismissalLifetime = 48 * 60 * 60 * 1000;

export function spokenReminder(...parts: (string | undefined)[]) {
  return parts.filter(part => part !== undefined).map(part => /[.!?…]$/.test(part) ? part : `${part}.`).join(' ');
}

export async function dismissalKey(scope: string, id: string) {
  const input = JSON.stringify([scope, id]);
  try {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    // Browsers without secure-context crypto can still dismiss in page memory.
    return input;
  }
}

function parseDismissals(raw: string | null, now: number, validKey: (key: string) => boolean): Dismissals {
  try {
    const values: unknown = JSON.parse(raw ?? '{}');
    if (!values || typeof values !== 'object') return {};
    return Object.fromEntries(Object.entries(values)
      .filter(([key, expiry]) => validKey(key) && typeof expiry === 'number' && expiry > now)
      .sort((a, b) => b[1] - a[1]).slice(0, 200));
  } catch {
    return {};
  }
}

export function readDismissals(raw: string | null, now = Date.now()): Dismissals {
  return parseDismissals(raw, now, key => /^[a-f0-9]{64}$/.test(key));
}

// Native has app-private file storage and uses the standalone API. Only the
// backend scope and opaque occurrence ID are needed to remember a dismissal.
export function nativeDismissalKey(scope: string, id: string) {
  return JSON.stringify([scope, id]);
}

export function readNativeDismissals(raw: string | null, now = Date.now()): Dismissals {
  return parseDismissals(raw, now, key => {
    try {
      const value: unknown = JSON.parse(key);
      return Array.isArray(value) && value.length === 2 &&
        typeof value[0] === 'string' && value[0].startsWith('standalone:') &&
        typeof value[1] === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value[1]);
    } catch { return false; }
  });
}

export function currentReminders(feed: ReminderFeed | undefined, now = new Date()) {
  return (feed?.enabled ? feed.reminders : []).filter(reminder =>
    reminder.local_date === localMoodDate(reminder.time_zone, now));
}

export function nextReminder(reminders: MoodReminder[], keys: Record<string, string>, dismissals: Dismissals, now = Date.now()) {
  return reminders.find(reminder => (dismissals[keys[reminder.id]] ?? 0) <= now);
}
