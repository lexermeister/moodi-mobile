import type { DemoReminder } from '../demo/demoSteps';
import { listReminders } from '../actions/actionsApi';
import { appNow } from '../demo/appClock';
import { selectDemoPushReminder } from './demoPushDomain';
import { loadDemoNativePush } from './pushEnvironment.ios';

/** Only explicit Next reminder taps can send a demo push to this iPhone. */
export async function prepareDemoReminderPush(): Promise<(reminder: DemoReminder) => Promise<void>> {
  const native = await loadDemoNativePush();
  const send = await native.prepareDemoPush();
  return async reminder => {
    const card = selectDemoPushReminder(await listReminders(), reminder, appNow());
    if (!card) throw new Error('The demo reminder was prepared, but its notification could not be found. It is still on Today.');
    await send(card);
  };
}
