import { useInAppReminders } from '../reminders/InAppReminderProvider';

export function useMoodReminders(_refreshKey: number) {
  return useInAppReminders().feed;
}
