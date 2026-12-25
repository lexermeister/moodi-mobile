export const reminderCategories = ['sessions', 'check_ins', 'actions'] as const;
export type ReminderCategory = typeof reminderCategories[number];
export type ReminderPreferences = Record<ReminderCategory, boolean>;

export type TodoReminderRule = {
  date: string;
  time: string;
  time_zone: string;
  state: 'enabled' | 'paused' | 'disabled';
};

type TodoReminder = TodoReminderRule & { id: string };
export type TodoReminderSettings = {
  available: boolean;
  confirmed: boolean;
  category_enabled: boolean;
  revision: number;
  reminder: TodoReminder | null;
};

export type TodoReminderCard = { id: string; action_id: string; text: string; context?: string | null; title?: string | null; expires_at: string; local_date?: string; time_zone?: string };

export function isTodoReminderCard(value: unknown): value is TodoReminderCard {
  return isRecord(value) && typeof value.id === 'string' && typeof value.action_id === 'string' &&
    typeof value.text === 'string' && typeof value.expires_at === 'string' &&
    [value.title, value.context].every(text => text === undefined || text === null || typeof text === 'string');
}

export type SessionReminderCard = { id: string; expires_at: string; kind: 'session'; text?: string; context?: string };

export function readSessionReminder(value: unknown): SessionReminderCard | undefined {
  if (!isRecord(value) || value.kind !== 'session' || typeof value.id !== 'string' || typeof value.expires_at !== 'string') return undefined;
  return {
    kind: 'session', id: value.id, expires_at: value.expires_at,
    ...(typeof value.text === 'string' && { text: value.text }),
    ...(typeof value.context === 'string' && { context: value.context }),
  };
}

/** An iPhone is discreet unless the backend says it shows details. */
export function readPushDevice(value: unknown) {
  if (!isRecord(value) || typeof value.available !== 'boolean' || typeof value.registered !== 'boolean') return undefined;
  return { available: value.available, registered: value.registered, details: value.details === true };
}

export type ScheduledReminderDay = { local_date: string; time_zone: string };
export type RecurringActionKind = 'activity' | 'practice';
export type RecurringReminderCard = TodoReminderCard & ScheduledReminderDay;
export type ActionReminder =
  | { kind: 'todo'; card: TodoReminderCard }
  | { kind: RecurringActionKind; card: RecurringReminderCard };

export function isRecurringReminderCard(value: unknown): value is RecurringReminderCard {
  return isRecord(value) && typeof value.local_date === 'string' &&
    typeof value.time_zone === 'string' && isTodoReminderCard(value);
}

export type RecurringReminderRule = Omit<TodoReminderRule, 'date'> & {
  cadence: 'daily' | 'weekdays' | 'weekly';
  weekly_weekday: number | null;
};
export type RecurringReminderSettings = {
  available: boolean;
  confirmed?: boolean;
  category_enabled: boolean;
  revision: number;
  reminder: RecurringReminderRule | null;
};

export function isRecurringReminderSettings(value: unknown): value is RecurringReminderSettings {
  if (!isRecord(value)) return false;
  const { reminder } = value;
  return typeof value.available === 'boolean' && typeof value.category_enabled === 'boolean' &&
    (value.confirmed === undefined || typeof value.confirmed === 'boolean') &&
    typeof value.revision === 'number' && (reminder === null ||
    (isRecord(reminder) && typeof reminder.time === 'string' && typeof reminder.time_zone === 'string' &&
      ['daily', 'weekdays', 'weekly'].includes(String(reminder.cadence)) &&
      (reminder.weekly_weekday === null || typeof reminder.weekly_weekday === 'number') &&
      ['enabled', 'paused', 'disabled'].includes(String(reminder.state))));
}

export function isReminderPreferences(value: unknown): value is ReminderPreferences {
  return isRecord(value) && reminderCategories.every(key => typeof value[key] === 'boolean');
}

export function isTodoReminderSettings(value: unknown): value is TodoReminderSettings {
  if (!isRecord(value)) return false;
  const { reminder } = value;
  return typeof value.available === 'boolean' && typeof value.confirmed === 'boolean' &&
    typeof value.category_enabled === 'boolean' && typeof value.revision === 'number' &&
    (reminder === null || (isRecord(reminder) && typeof reminder.id === 'string' &&
      typeof reminder.date === 'string' && typeof reminder.time === 'string' &&
      typeof reminder.time_zone === 'string' && ['enabled', 'paused', 'disabled'].includes(String(reminder.state))));
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
