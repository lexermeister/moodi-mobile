import { dismissalKey, dismissalStorageKey, readDismissals, type Dismissals } from './inAppReminderDomain';

export const reminderKey = dismissalKey;

function storedDismissals() {
  try { return readDismissals(localStorage.getItem(dismissalStorageKey)); }
  catch { return {}; }
}

export async function loadReminderDismissals(): Promise<Dismissals> {
  return storedDismissals();
}

export function saveReminderDismissal(key: string, expiry: number) {
  if (!/^[a-f0-9]{64}$/.test(key)) return;
  try {
    localStorage.setItem(dismissalStorageKey, JSON.stringify({ ...storedDismissals(), [key]: expiry }));
  } catch { /* The in-memory dismissal still applies. */ }
}

export function subscribeToReminderDismissals(onChange: (dismissals: Dismissals) => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === dismissalStorageKey) onChange(readDismissals(event.newValue));
  }
  window.addEventListener('storage', onStorage);
  return () => window.removeEventListener('storage', onStorage);
}

export function watchReminderForeground(resume: () => void, pause: () => void) {
  function onVisibility() {
    if (document.visibilityState === 'visible') resume();
    else pause();
  }
  function onFocus() {
    if (document.visibilityState === 'visible') resume();
  }
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', onFocus);
  onFocus();
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('online', onFocus);
  };
}
