import { useSyncExternalStore } from 'react';

/** Room for the controls, the phone and the agent inspector side by side. */
export const wideDemo = '(min-width: 1180px)';
const storageKey = 'moodi.demo-controls';
const listeners = new Set<() => void>();
let state: { wide: boolean; shown: boolean; open: boolean } | undefined;

function remembered() {
  // Hiding is a preference of this browser, so it outlives a restarted demo.
  try { return localStorage.getItem(storageKey) !== 'hidden'; } catch { return true; }
}

function read() {
  state ??= { wide: window.matchMedia(wideDemo).matches, shown: remembered(), open: false };
  return state;
}

function update(change: Partial<NonNullable<typeof state>>) {
  state = { ...read(), ...change };
  listeners.forEach(listener => listener());
}

function subscribe(listener: () => void) {
  const media = window.matchMedia(wideDemo);
  const resize = () => update({ wide: media.matches, open: false });
  listeners.add(listener);
  media.addEventListener('change', resize);
  return () => { listeners.delete(listener); media.removeEventListener('change', resize); };
}

/** Beside the phone the controls stay until hidden. On a small screen they cover the app, so they open on request. */
export function showDemoPanel(visible: boolean) {
  if (!read().wide) { update({ open: visible }); return; }
  try { localStorage.setItem(storageKey, visible ? 'shown' : 'hidden'); } catch { /* Lasts for this page. */ }
  update({ shown: visible });
}

/** Let the app show what a control just did. Only the small-screen panel is in its way. */
export function uncoverApp() {
  if (read().open) update({ open: false });
}

export function useDemoPanel() {
  const { wide, shown, open } = useSyncExternalStore(subscribe, read, read);
  return { wide, visible: wide ? shown : open };
}
