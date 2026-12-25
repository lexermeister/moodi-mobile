import { useEffect, useRef } from 'react';
import { useInspectorSample } from './inspectSession.web';
import { timeline, type Row } from './timeline';
import { useAgentRun } from './useAgentRun.web';
import './inspector.web.css';

const goals = {
  wave: 'Moodi Wave',
  review_session: 'Review session actions',
  record_mood: 'Record mood',
  prepare_session: 'Prepare for next session',
};
const states = { running: 'Working', waiting_for_user: 'Paused', stopped: 'Stopped', completed: 'Done' };
const markers = { running: '', waiting: 'Ⅱ', succeeded: '✓', failed: '!', abandoned: '–' };

function Step({ row }: { row: Row }) {
  return <li data-state={row.state} className="agent-line">
    <span className="agent-mark" role="img" aria-label={row.state}>{markers[row.state]}</span>
    <div className="agent-step">
      {row.turn != null && <h3>Step {row.turn}</h3>}
      {row.decision && <div className="agent-event">
        <span className={row.decision === 'Replan' ? 'agent-turn' : undefined}>{row.decision}</span>
        <strong>{row.state === 'abandoned' ? <s>{row.title}</s> : row.title}</strong>
      </div>}
      {row.reason && <div className="agent-event">
        <span>Why</span><span>{row.reason}</span>
      </div>}
      {row.tool && <div className="agent-event">
        <span>Execute</span>
        <code>{row.tool}(){row.duration != null && <small> · {row.duration} ms</small>}</code>
      </div>}
      {row.turn != null && row.result && <div className="agent-event">
        <span>Observe</span><span>{row.result}</span>
      </div>}
      {row.turn == null && <div className={row.label ? 'agent-event' : undefined}>
        {row.label && <span>{row.label}</span>}
        <div><strong>{row.title}</strong>{row.result && <div className="agent-result">{row.result}</div>}</div>
      </div>}
    </div>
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
      target.startsWith('wave/') ? 'Checking your request…' :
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
        {snapshot.status === 'completed' &&
          <Step row={{ id: 0, title: 'Goal completed', state: 'succeeded' }} />}
        {snapshot.status === 'running' && rows.at(-1)?.state !== 'running' &&
          <Step row={{ id: 0, title: 'Choosing next step…', state: 'running' }} />}
      </ol>
    </>}
  </aside>;
}

export function AgentInspector() {
  const target = useInspectorSample();
  return target && target !== 'hidden' ? <Run key={target} target={target} /> : null;
}
