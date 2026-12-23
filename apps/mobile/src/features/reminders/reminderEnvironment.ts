import { File, Paths } from 'expo-file-system';
import { AppState } from 'react-native';
import { nativeDismissalKey, readNativeDismissals } from './inAppReminderDomain';
import type { Dismissals } from './inAppReminderDomain';

const dismissalFile = new File(Paths.document, 'reminder-dismissals.json');
let pendingWrite = Promise.resolve();

export async function reminderKey(scope: string, id: string) {
  return nativeDismissalKey(scope, id);
}

async function readStoredDismissals() {
  try {
    return dismissalFile.exists ? readNativeDismissals(await dismissalFile.text()) : {};
  } catch {
    return {};
  }
}

export async function loadReminderDismissals(): Promise<Dismissals> {
  await pendingWrite;
  return readStoredDismissals();
}

export function saveReminderDismissal(key: string, expiry: number) {
  pendingWrite = pendingWrite.then(async () => {
    const dismissals = readNativeDismissals(JSON.stringify({ ...await readStoredDismissals(), [key]: expiry }));
    const temporary = new File(Paths.document, 'reminder-dismissals.tmp');
    let moved = false;
    try {
      temporary.create({ overwrite: true });
      await temporary.write(JSON.stringify(dismissals));
      await temporary.move(dismissalFile, { overwrite: true });
      moved = true;
    } finally {
      if (!moved && temporary.exists) temporary.delete();
    }
  }).catch(() => { /* The in-memory dismissal still applies. */ });
}

export function subscribeToReminderDismissals(_onChange: (dismissals: Dismissals) => void) {
  // Native uses a single application instance.
  return () => {};
}

export function watchReminderForeground(resume: () => void, pause: () => void) {
  const subscription = AppState.addEventListener('change', state => {
    if (state === 'active') resume();
    else pause();
  });
  if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') resume();
  return () => subscription.remove();
}
