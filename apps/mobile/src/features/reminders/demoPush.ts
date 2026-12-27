import type { DemoReminder } from '../demo/demoSteps';

/** Web and non-iOS platforms keep their existing in-app demo delivery. */
export async function prepareDemoReminderPush(): Promise<((reminder: DemoReminder) => Promise<void>) | undefined> {
  return undefined;
}
