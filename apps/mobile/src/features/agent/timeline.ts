// All copy is local. Never render provider output, tool arguments or arbitrary trace strings.
const decisions = {
  resolve_actions: 'Check for duplicates',
  read_schedule: 'Check the schedule',
  read_review_state: 'Check saved decision',
  review_setup: 'Suggest a new action',
  review_reuse: 'Suggest existing check-in',
  review_conflict: 'Flag a scale mismatch',
  review_remaining: 'Review pending items',
  finish: 'Finish review',
};

const outcomes = {
  needs_setup: 'New action needed', already_active: 'Matching check-in found',
  conflict: 'Rating scales differ', mixed: 'Several actions to review',
  scheduled: 'Reminder already set', unscheduled: 'No reminder set',
  review_changed: 'Review changed', summary_pending: 'Waiting for summary review',
  actions_pending: 'Waiting for action review', confirmation_pending: 'Awaiting confirmation',
  activated: 'Added', linked_existing: 'Existing check-in linked', rejected: 'Skipped',
  confirmed: 'Decisions saved', superseded: 'Session changed', interrupted: 'Run interrupted',
  limit: 'Planning limit reached', unavailable: 'Agent unavailable',
};

type TraceEvent = {
  id: number;
  turn: number;
  kind: 'decision' | 'replan' | 'tool_call' | 'observation' | 'verification' | 'stop';
  choice: keyof typeof decisions | null;
  previous: keyof typeof decisions | null;
  outcome: keyof typeof outcomes | null;
  state: 'running' | 'succeeded' | 'failed';
  elapsed_ms: number | null;
};

export type Snapshot = {
  run_id: string;
  revision: number;
  status: 'running' | 'waiting_for_user' | 'completed' | 'stopped';
  events: TraceEvent[];
};

export type Row = {
  id: number;
  title: string;
  state: TraceEvent['state'] | 'waiting' | 'abandoned';
  result?: string;
  previous?: string;
  tool?: string;
  duration?: number | null;
};

export function readSnapshot(data: Snapshot, last: Snapshot | null) {
  if (!data || !/^[a-f0-9-]{36}$/.test(data.run_id) || !Number.isSafeInteger(data.revision) ||
    !['running', 'waiting_for_user', 'completed', 'stopped'].includes(data.status) ||
    !Array.isArray(data.events) || data.events.some((e, i) => e.id !== i + 1 ||
      (e.choice !== null && !Object.hasOwn(decisions, e.choice)) ||
      (e.previous !== null && !Object.hasOwn(decisions, e.previous)) ||
      (e.outcome !== null && !Object.hasOwn(outcomes, e.outcome)))) {
    throw new Error('Invalid agent snapshot');
  }
  if (last && (last.run_id !== data.run_id || last.revision >= data.revision)) return last;
  return data;
}

export function timeline(snapshot: Snapshot): Row[] {
  const rows: Row[] = [];
  for (const event of snapshot.events) {
    const row = rows.at(-1);
    if ((event.kind === 'decision' || event.kind === 'replan') && event.choice) {
      rows.push({ id: event.id, title: decisions[event.choice], state: 'running',
        previous: event.previous ? decisions[event.previous] : undefined });
    } else if (event.kind === 'tool_call' && row && event.choice) {
      row.tool = event.choice;
      row.duration = event.elapsed_ms;
      row.state = event.state;
    } else if (event.kind === 'observation' && row && event.outcome) {
      row.state = event.outcome === 'review_changed' ? 'abandoned' : 'succeeded';
      row.result = row.tool === 'read_review_state' && event.outcome.endsWith('_pending')
        ? 'Review still open' : outcomes[event.outcome];
    } else if (event.kind === 'verification' && event.outcome) {
      const waiting = event.outcome.endsWith('_pending');
      if (!waiting && row?.title === decisions.finish && row.state === 'running') {
        row.title = 'Review saved';
        row.state = 'succeeded';
        if (rows.at(-2)?.result !== outcomes[event.outcome]) row.result = outcomes[event.outcome];
        continue;
      }
      if (row?.state === 'waiting') rows.pop();
      else if (row?.state === 'running') row.state = 'succeeded';
      rows.push({ id: event.id, title: waiting ? 'Your decision' : 'Review saved',
        result: outcomes[event.outcome], state: waiting ? 'waiting' : 'succeeded' });
    } else if (event.kind === 'stop' && event.outcome) {
      if (row?.state === 'running' || row?.state === 'failed') {
        row.state = 'failed';
        row.result = outcomes[event.outcome];
      } else rows.push({ id: event.id, title: outcomes[event.outcome], state: 'failed' });
    }
  }
  return rows;
}
