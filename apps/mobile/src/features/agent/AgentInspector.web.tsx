import { useEffect, useRef } from 'react';
import { useInspectorSample } from './inspectSession.web';
import { timeline, type Row } from './timeline';
import { useAgentRun } from './useAgentRun.web';
import './inspector.web.css';

const goals = {
  review_session: 'Review session actions',
  record_mood: 'Record mood',
  prepare_session: 'Prepare for next session',
};
const states = { running: 'Working', waiting_for_user: 'Paused', stopped: 'Stopped', completed: 'Done' };
const markers = { running: '', waiting: 'Ⅱ', succeeded: '✓', failed: '!', abandoned: '–' };

function Step({ row }: { row: Row }) {
  const content = <>
    <span className="agent-mark" aria-hidden="true">{markers[row.state]}</span>
    <span>
      {row.previous && <span className="agent-turn" aria-label="Replanned">↳ </span>}
      <strong>{row.state === 'abandoned' ? <s>{row.title}</s> : row.title}</strong>
      {row.result && <span className="agent-result">{row.result}</span>}
    </span>
  </>;
  return <li data-state={row.state}>
    {row.tool ? <details>
      <summary>{content}</summary>
      <code>{row.tool}(){row.duration != null && ' · ' + row.duration + ' ms'}</code>
    </details> : <div className="agent-line">{content}</div>}
  </li>;
}

function Run({ target }: { target: string }) {
  const { snapshot, error } = useAgentRun(target);
  const list = useRef<HTMLOListElement>(null);
  const follow = useRef(true);
  const rows = snapshot ? timeline(snapshot) : [];
  const status = error || (snapshot ? states[snapshot.status] : ['idle', 'brief-idle'].includes(target) ? 'Ready'
    : target === 'failed' ? 'Stopped' : 'Preparing');
  useEffect(() => {
    const el = list.current;
    if (el && follow.current) el.scrollTop = el.scrollHeight;
  }, [snapshot]);
  return <aside className="moodi-inspector" aria-label="Agent execution">
    <header><h2>Moodi agent</h2><span role="status">{status}</span></header>
    {!snapshot || !rows.length ? <p className="agent-empty">{error ? null :
      target === 'brief-idle' ? 'Prepare for next session' :
      target.startsWith('briefs/') ? 'Preparing your brief…' :
      target.startsWith('check-ins/') ? 'Preparing your check-in…' :
      target === 'idle' ? 'Choose a sample session to begin.' :
      target === 'failed' ? 'Sample unavailable' :
      target === 'preparing' ? 'Preparing session insights…' : 'Checking the plan…'}</p> : <>
      <p className="agent-goal">{goals[snapshot.goal]}</p>
      <ol ref={list} aria-live="polite" onScroll={event => {
        const el = event.currentTarget;
        follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32;
      }}>
        {rows.map(row => <Step key={row.id} row={row} />)}
        {snapshot?.status === 'running' && rows.at(-1)?.state !== 'running' &&
          <Step row={{ id: 0, title: 'Choosing next step…', state: 'running' }} />}
      </ol>
    </>}
  </aside>;
}

export function AgentInspector() {
  const target = useInspectorSample();
  return target && target !== 'hidden' ? <Run key={target} target={target} /> : null;
}
