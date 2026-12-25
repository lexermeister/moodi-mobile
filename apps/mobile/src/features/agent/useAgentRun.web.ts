import { useEffect, useState } from 'react';
import { moodiFetch } from '../demo/workspaceSession';
import { isWaveSending } from './inspectSession.web';
import { readSnapshot, type Snapshot } from './timeline';

const runs = '/api/demo/agent/runs';

export function useAgentRun(target: string) {
  const [view, setView] = useState<{ snapshot: Snapshot | null; error?: string }>({ snapshot: null });
  useEffect(() => {
    const inline = /^(?:wave\/[a-f0-9-]{36}|check-ins\/[a-f0-9-]{36}\/[a-f0-9-]{36}|briefs\/[a-f0-9-]{36}(?:\?brief_id=[a-f0-9]{64})?)$/.test(target);
    if (!inline && !target.startsWith('{')) return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    let snapshot: Snapshot | null = null;
    let disposed = false;
    let finished = false;
    let retries = 0;
    let refresh = false;
    let emptyReads = 0;
    function wake() {
      if (!inline) return;
      finished = false;
      emptyReads = 0;
      if (active) refresh = true;
      else void poll();
    }
    let timer: ReturnType<typeof setTimeout>;
    let active: AbortController | undefined;

    async function poll() {
      clearTimeout(timer);
      if (disposed || active || finished || document.hidden || !desktop.matches) return;
      active = new AbortController();
      const deadline = setTimeout(() => active?.abort(), 8000);
      const waiting = snapshot?.status === 'waiting_for_user';
      const path = inline ? '/api/demo/agent/' + target : snapshot ? runs + '/' + snapshot.run_id + (waiting ? '/recheck' : '') : runs;
      try {
        const response = await moodiFetch(path, {
          method: !inline && (!snapshot || waiting) ? 'POST' : 'GET',
          ...(!inline && !snapshot && { headers: { 'Content-Type': 'application/json' }, body: target }),
          signal: active.signal,
        });
        if (disposed) return;
        if ([401, 403, 404, 409, 422].includes(response.status)) {
          finished = true;
          setView({ snapshot: null, error: 'Session unavailable' });
          return;
        }
        if (!response.ok) throw new Error('Unavailable');
        const data = await response.json();
        if (disposed) return;
        if (inline && data === null) {
          if (target.includes('?brief_id=')) {
            finished = true;
            setView({ snapshot: null, error: 'Brief already saved' });
          } else if (!isWaveSending(target) && ++emptyReads >= 8) {
            finished = true;
            setView({ snapshot: null, error: 'No active run' });
          }
          return;
        }
        const update = readSnapshot(data, snapshot);
        if (disposed) return;
        if (update !== snapshot || retries) setView({ snapshot: update });
        snapshot = update;
        retries = 0;
        finished = ['completed', 'stopped'].includes(update.status) && !isWaveSending(target);
      } catch {
        if (disposed) return;
        retries++;
        setView({ snapshot, error: 'Reconnecting…' });
      } finally {
        active = undefined;
        clearTimeout(deadline);
        if (refresh && !disposed) {
          refresh = false;
          wake();
        } else if (!disposed && !finished && !document.hidden && desktop.matches) {
          timer = setTimeout(poll, retries ? Math.min(1000 * 2 ** retries, 12000)
            : snapshot?.status === 'waiting_for_user' && !isWaveSending(target) ? 3000 : 500);
        }
      }
    }

    void poll();
    window.addEventListener('moodi:agent-update', wake);
    desktop.addEventListener('change', poll);
    document.addEventListener('visibilitychange', poll);
    window.addEventListener('moodi:review-saved', poll);
    return () => {
      disposed = true;
      active?.abort();
      clearTimeout(timer);
      window.removeEventListener('moodi:agent-update', wake);
      desktop.removeEventListener('change', poll);
      document.removeEventListener('visibilitychange', poll);
      window.removeEventListener('moodi:review-saved', poll);
    };
  }, [target]);
  return view;
}
