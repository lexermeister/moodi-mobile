import { NativeReminderBanner } from './NativeReminderBanner';

/** Only the simulated guest demo uses an in-app card on iPhone. Normal iOS reminders use push. */
export function InAppReminderBanner({ top }: { top?: number }) {
  return <NativeReminderBanner top={top} demoOnly />;
}
