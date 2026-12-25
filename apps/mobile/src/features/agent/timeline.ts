// All copy is local. Never render provider output, tool arguments or arbitrary trace strings.
const decisions = {
  read_check_ins: 'Check recent entries',
  read_agreement: 'Check the agreement',
  open_today: 'Ask about today',
  open_with_history: 'Personalize the check-in',
  ask_question: 'Ask a follow-up',
  suggest_note: 'Suggest a session note',
  end_reflection: 'End reflection',
  summarize_entry: 'Summarize the check-in',
  assess_patterns: 'Check for a mood pattern',
  read_progress: 'Check activities and practice',
  find_topics: 'Find saved topics',
  brief_experiences: 'Focus on experiences',
  brief_patterns: 'Compare recorded days',
  brief_topics: 'Focus on saved topics',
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
  no_history: 'No recent check-ins', history_found: 'Recent check-ins',
  agreement_found: 'Measurements agreed', opening_ready: 'Question ready',
  rating_pending: 'Waiting for a rating', reply_pending: 'Waiting for a reply',
  check_in_pending: 'Waiting for confirmation', note_pending: 'Waiting for note review',
  question_ready: 'Question ready', note_proposed: 'Ready for review',
  reflection_done: 'Reflection complete', summary_ready: 'Summary ready',
  entry_saved: 'Check-in saved', note_saved: 'Check-in and note saved',
  no_ratings: 'No comparable ratings', limited_ratings: 'Too few days to compare',
  comparable_ratings: 'Comparable days', no_progress: 'No activity reports',
  progress_found: 'Activity reports', no_topics: 'No saved topics', topics_found: 'Saved topics',
  brief_ready: 'Brief ready', rating_received: 'Rating received', reply_received: 'Reply received',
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
  kind: 'decision' | 'replan' | 'tool_call' | 'observation' | 'input' | 'verification' | 'stop';
  choice: keyof typeof decisions | null;
  previous: keyof typeof decisions | null;
  outcome: keyof typeof outcomes | null;
  state: 'running' | 'succeeded' | 'failed' | 'abandoned';
  count?: number | null;
  tool?: 'finish_reflection' | 'generate_brief' | 'prepare_check_in' | null;
  elapsed_ms: number | null;
};

export type Snapshot = {
  run_id: string;
  goal: 'review_session' | 'record_mood' | 'prepare_session';
  revision: number;
  status: 'running' | 'waiting_for_user' | 'completed' | 'stopped';
  events: TraceEvent[];
};

export type Row = {
  id: number;
  title: string;
  state: TraceEvent['state'] | 'waiting';
  result?: string;
  previous?: string;
  tool?: string;
  duration?: number | null;
};

export function readSnapshot(data: Snapshot, last: Snapshot | null) {
  if (!data || !/^[a-f0-9-]{36}$/.test(data.run_id) || !Number.isSafeInteger(data.revision) ||
    !['running', 'waiting_for_user', 'completed', 'stopped'].includes(data.status) ||
    (data.goal !== undefined && !['review_session', 'record_mood', 'prepare_session'].includes(data.goal)) ||
    !Array.isArray(data.events) || data.events.some((e, i) => e.id !== i + 1 ||
      (e.tool != null && !['finish_reflection', 'generate_brief', 'prepare_check_in'].includes(e.tool)) ||
      (e.count != null && (!Number.isSafeInteger(e.count) || e.count < 0)) ||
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
    let row = rows.at(-1);
    if (event.kind === 'input' && event.outcome && row?.state === 'succeeded') {
      row.result = outcomes[event.outcome];
    } else if ((event.kind === 'decision' || event.kind === 'replan') && event.choice) {
      rows.push({ id: event.id, title: decisions[event.choice], state: 'running',
        previous: event.previous ? decisions[event.previous] : undefined });
    } else if (event.kind === 'tool_call' && event.choice) {
      // A screen can request a summary directly without a planner decision.
      if (!row || row.state !== 'running' || row.tool) {
        row = { id: event.id, title: decisions[event.choice], state: event.state };
        rows.push(row);
      }
      row.tool = event.tool ?? event.choice;
      row.duration = event.elapsed_ms;
      row.state = event.state;
    } else if (event.kind === 'observation' && row && event.outcome) {
      row.state = event.outcome === 'review_changed' ? 'abandoned' : 'succeeded';
      row.result = row.tool === 'read_review_state' && event.outcome.endsWith('_pending')
        ? 'Review still open' : outcomes[event.outcome];
      if (event.count && ['history_found', 'topics_found', 'progress_found', 'comparable_ratings'].includes(event.outcome)) {
        const noun = row.result.toLowerCase();
        row.result = `${event.count} ${event.count === 1 ? noun.slice(0, -1) : noun}`;
      }
      if (event.outcome === 'limited_ratings') row.result = event.count === 1 ? 'Only one rated day' : 'Too few days to compare';
      if (['question_ready', 'reflection_done', 'summary_ready'].includes(event.outcome)) row.result = undefined;
    } else if (event.kind === 'verification' && event.outcome) {
      if (snapshot.goal === 'record_mood') {
        if (event.outcome.endsWith('_pending') && (event !== snapshot.events.at(-1) || snapshot.status !== 'waiting_for_user')) continue;
        rows.push({ id: event.id, title: outcomes[event.outcome],
          state: event.outcome.endsWith('_pending') ? 'waiting' : 'succeeded' });
        continue;
      }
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
