import { useSyncExternalStore } from 'react';
import { setAppClockOffset } from './appClock';
import { demoControlsAllowed, isDemoCycle, type DemoCycle, type DemoReminder } from './demoSteps';
import { isPrivateSession, moodiFetch, workspacesEnabled } from './workspaceSession';

const path = '/api/demo/cycle';
// Undefined until the server has answered, and null when it has no demo controls.
let cycle: DemoCycle | null | undefined;
let sent: DemoReminder | undefined;
// A slow read must not undo what a control has done since it started.
let changes = 0;
let reading: { version: number; promise: Promise<void> } | undefined;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function show(next: DemoCycle | null | undefined) {
  cycle = next;
  setAppClockOffset(next ? Math.round(next.offset_seconds * 1000) : 0);
  listeners.forEach(listener => listener());
}

/** Invalidate pending demo reads and clear the old workspace's clock and reminder. */
export function clearDemoCycle() {
  changes += 1;
  sent = undefined;
  show(undefined);
}

/** Browser guests and explicitly enabled native guests may use the demo controls. */
export function hasDemoControls() {
  return demoControlsAllowed({
    browser: typeof document !== 'undefined',
    nativeEnabled: process.env.EXPO_PUBLIC_NATIVE_DEMO_CONTROLS === '1',
    workspaces: workspacesEnabled(),
    privateSession: isPrivateSession(),
  });
}

async function request(suffix = '', body?: object) {
  const response = await moodiFetch(path + suffix, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  if (response.status === 404) return undefined;
  throw new Error(typeof data?.detail === 'string' ? data.detail : 'The demo could not continue. Please try again.');
}

/** Read where this workspace is in the week. A server without the controls leaves them hidden. */
export function loadDemoCycle(): Promise<void> {
  if (!hasDemoControls()) return Promise.resolve();
  const started = changes;
  if (reading?.version === started) return reading.promise;
  const promise = request().then(next => {
    if (started === changes) show(isDemoCycle(next) ? next : null);
  }).finally(() => {
    if (reading?.promise === promise) reading = undefined;
  });
  reading = { version: started, promise };
  return promise;
}

async function control(suffix: string, body: object) {
  if (!hasDemoControls()) throw new Error('The demo controls are unavailable.');
  changes += 1;
  try {
    const data = await request(suffix, body);
    const next = data?.state ?? data;
    if (!isDemoCycle(next)) throw new Error('The demo controls are unavailable.');
    changes += 1;
    return { next, delivered: data.delivered === true };
  } catch (error) {
    changes += 1;
    void loadDemoCycle().catch(() => {});
    throw error;
  }
}

/** Move to the next approved reminder. False means Moodi had nothing to send for it. */
export async function advanceDemo(reminder: DemoReminder) {
  const { next, delivered } = await control('/advance', { expected: reminder.at });
  sent = delivered ? reminder : undefined;
  show(next);
  return delivered;
}

export async function simulateDemoWeek() {
  const { next } = await control('/simulate', {});
  sent = undefined;
  show(next);
}

export function useDemoCycle() {
  return useSyncExternalStore(subscribe, () => cycle, () => undefined);
}

/** The reminder the controls sent last, so the app shows that one first. */
export function useDemoReminder() {
  return useSyncExternalStore(subscribe, () => sent, () => undefined);
}

/** Whether the demo filled in this record, instead of the person using it. */
export function useSimulated() {
  const ids = useDemoCycle()?.simulated_ids;
  return (id: string | undefined) => Boolean(id && ids?.includes(id));
}
