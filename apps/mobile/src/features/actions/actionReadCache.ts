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

let resetVersion = 0;
const resetListeners = new Set<() => void>();

export function resetActionReads() {
  actionReads.clear();
  resetVersion += 1;
  resetListeners.forEach(listener => listener());
}

export const getActionResetVersion = () => resetVersion;

export function subscribeToActionReset(listener: () => void) {
  resetListeners.add(listener);
  return () => { resetListeners.delete(listener); };
}
