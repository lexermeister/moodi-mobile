/**
 * The time Moodi goes by when it asks what day it is.
 *
 * It is the device's own time everywhere except a guest demo workspace that has been moved ahead. The server keeps
 * that workspace's clock and this follows it, so "today" means the same day on both sides. Timers, recordings and
 * link expiries measure real time and keep using `Date.now()`.
 */
let offset = 0;
const listeners = new Set<() => void>();

export function appNow() {
  return new Date(Date.now() + offset);
}

export function appClockOffset() {
  return offset;
}

export function setAppClockOffset(milliseconds: number) {
  if (milliseconds === offset) return;
  offset = milliseconds;
  listeners.forEach(listener => listener());
}

export function subscribeToAppClock(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
