import { useSyncExternalStore } from 'react';

// A phone always has the web panel's narrow-screen behavior (no side panel).
let open = false;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function showDemoPanel(visible: boolean) {
  if (visible === open) return;
  open = visible;
  listeners.forEach(listener => listener());
}
export function uncoverApp() { showDemoPanel(false); }
export function useDemoPanel() {
  return { wide: false, visible: useSyncExternalStore(subscribe, () => open, () => false) };
}
