import { useEffect, useState } from 'react';
import { moodiFetch } from '../demo/workspaceSession';
import { readSnapshot, type Snapshot } from './timeline';

const runs = '/api/demo/agent/runs';

export function useAgentRun(target: string) {
  const [view, setView] = useState<{ snapshot: Snapshot | null; error?: string }>({ snapshot: null });
  useEffect(() => {
    if (!target.startsWith('{')) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    let snapshot: Snapshot | null = null;
    let disposed = false;
    let finished = false;
    let retries = 0;
    let timer: ReturnType<typeof setTimeout>;
    let active: AbortController | undefined;

    async function poll() {
      clearTimeout(timer);
      if (disposed || active || finished || document.hidden || !desktop.matches) return;
      active = new AbortController();
      const deadline = setTimeout(() => active?.abort(), 8000);
      const waiting = snapshot?.status === 'waiting_for_user';
      const path = snapshot ? runs + '/' + snapshot.run_id + (waiting ? '/recheck' : '') : runs;
      try {
        const response = await moodiFetch(path, {
          method: !snapshot || waiting ? 'POST' : 'GET',
          ...(!snapshot && { headers: { 'Content-Type': 'application/json' }, body: target }),
          signal: active.signal,
        });
        if (disposed) return;
        if ([401, 403, 404, 409, 422].includes(response.status)) {
          finished = true;
          setView({ snapshot: null, error: 'Session unavailable' });
          return;
        }
        if (!response.ok) throw new Error('Unavailable');
        const update = readSnapshot(await response.json(), snapshot);
        if (disposed) return;
        if (update !== snapshot || retries) setView({ snapshot: update });
        snapshot = update;
        retries = 0;
        finished = ['completed', 'stopped'].includes(update.status);
      } catch {
        if (disposed) return;
        retries++;
        setView({ snapshot, error: 'Reconnecting…' });
      } finally {
        active = undefined;
        clearTimeout(deadline);
        if (!disposed && !finished && !document.hidden && desktop.matches) {
          timer = setTimeout(poll, retries ? Math.min(1000 * 2 ** retries, 12000)
            : snapshot?.status === 'waiting_for_user' ? 3000 : 500);
        }
      }
    }

    void poll();
    desktop.addEventListener('change', poll);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('moodi:review-saved', poll);
    return () => {
      disposed = true;
      active?.abort();
      clearTimeout(timer);
      desktop.removeEventListener('change', poll);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('moodi:review-saved', poll);
    };
  }, [target]);
  return view;
}
