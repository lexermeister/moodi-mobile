export function createActionReadCache(maxAgeMs: number, now = Date.now) {
  const entries = new Map<string, { promise: Promise<unknown>; expiresAt: number }>();

  return {
    read<T>(key: string, load: () => Promise<T>, reuseRecent = true): Promise<T> {
      const cached = entries.get(key);
      if (reuseRecent && cached && cached.expiresAt > now()) return cached.promise as Promise<T>;

      const entry = {
        expiresAt: Infinity,
        promise: load().then(value => {
          entry.expiresAt = now() + maxAgeMs;
          return value;
        }, error => {
          if (entries.get(key) === entry) entries.delete(key);
          throw error;
        }),
      };
      entries.set(key, entry);
      return entry.promise;
    },
    clear() {
      entries.clear();
    },
  };
}

export const actionReads = createActionReadCache(30_000);

function createVersion() {
  let version = 0;
  const listeners = new Set<() => void>();
  return {
    get: () => version,
    bump() {
      version += 1;
      listeners.forEach(listener => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

const reset = createVersion();
export const getActionResetVersion = reset.get;
export const subscribeToActionReset = reset.subscribe;

export function resetActionReads() {
  actionReads.clear();
  reset.bump();
}

const plan = createVersion();
export const getActionPlanVersion = plan.get;
export const subscribeToActionPlan = plan.subscribe;

/**
 * After a write, nothing read before it is reused. When it added an action or moved one, the screen in view also reads
 * again, because the person may have left the review before the save finished.
 */
export function actionsWritten(path: string) {
  actionReads.clear();
  if (/\/(?:review|confirmation|schedule|due-date)(?:\?|$)/.test(path)) plan.bump();
}
