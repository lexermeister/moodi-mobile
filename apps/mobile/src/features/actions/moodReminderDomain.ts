export type MoodReminder = {
  id: string;
  action_id: string;
  entry_id: string;
  local_date: string;
  text: string;
  time_zone: string;
  published_at: string;
};

export function isMoodReminder(value: unknown): value is MoodReminder {
  if (!value || typeof value !== 'object') return false;
  const item = value as Record<string, unknown>;
  return ['id', 'action_id', 'entry_id', 'local_date', 'text', 'time_zone', 'published_at']
    .every(key => typeof item[key] === 'string');
}
