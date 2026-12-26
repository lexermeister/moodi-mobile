// All copy is local. Never render provider output, tool arguments or arbitrary trace strings.
const decisions = {
  read_wave_actions: 'Find matching actions',
  resolve_wave_match: 'Resolve the action',
  summarize_wave_activity: 'Summarize the activity note',
  summarize_wave_practice: 'Summarize the breathing notes',
  read_wave_reminders: 'Check reminders',
  read_wave_memory: 'Look through saved records',
  show_wave_memory: 'Show saved records',
  show_wave_actions: 'Show open and finished actions',
  complete_wave_action: 'Record the outcome',
  log_wave_mood: 'Start mood check-in',
  continue_wave_mood: 'Continue mood check-in',
  save_wave_mood: 'Save the mood check-in',
  open_wave_action: 'Open the action',
  update_wave_reminder: 'Update the reminder',
  open_wave_reminders: 'Open reminders',
  open_wave_recording: 'Open recording',
  open_wave_review: 'Open session review',
  open_wave_brief: 'Open next-session prep',
  clarify_wave: 'Ask a question',
  reply_wave: 'Reply',
  continue_wave_report: 'Fill in the report',
  offer_wave_note: 'Offer to keep a note',
  continue_wave_note: 'Fill in the note',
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
  wave_practice_summarized: 'Breathing summary ready', wave_practice_note_kept: 'Original breathing notes saved',
  wave_activity_summarized: 'Activity summary ready', wave_activity_note_kept: 'Original activity note saved',
  wave_message_received: 'Message received', wave_activity_selected: 'Activity selected',
  wave_reminder_opened: 'Reminder opened', wave_one_match: 'One matching action',
  wave_multiple_matches: 'Several matching actions',
  wave_actions_found: 'Actions checked', wave_no_match: 'No matching action', wave_reminders_found: 'Reminders checked',
  wave_memory_found: 'Saved records found', wave_memory_empty: 'Nothing saved fits',
  wave_already_saved: 'Already saved or unavailable', wave_saved: 'Saved',
  wave_opened: 'Ready to open', wave_clarification_pending: 'Waiting for clarification',
  wave_mood_consent_pending: 'Waiting for permission to record mood',
  wave_mood_rating_pending: 'Waiting for the mood rating or label',
  wave_mood_details_pending: 'Waiting for mood context',
  wave_mood_ready: 'Mood answers ready',
  wave_confirmation_pending: 'Waiting for a yes to the draft', wave_note_pending: 'Waiting for the note',
  wave_report_pending: 'Waiting for report details', wave_left_unlogged: 'Left unlogged',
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

const reasons = {
  workspace_lookup: 'Check what’s in the workspace first.',
  new_request: 'Use the latest request and the chat context.',
  tool_results: 'Choose the next step using the lookup results.',
  user_clarified: 'Continue using the reply to the earlier question.',
  resume_report: 'Fill in the report that’s already open.',
  target_verified: 'Only one action matched.',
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
  basis?: keyof typeof reasons | null;
  tool?: 'finish_reflection' | 'generate_brief' | 'prepare_check_in' | null;
  elapsed_ms: number | null;
};

export type Snapshot = {
  run_id: string;
  goal: 'review_session' | 'record_mood' | 'prepare_session' | 'wave';
  revision: number;
  status: 'running' | 'waiting_for_user' | 'completed' | 'stopped';
  events: TraceEvent[];
};

export type Row = {
  id: number;
  turn?: number;
  decision?: 'Decide' | 'Replan';
  title: string;
  label?: 'Wait' | 'Input' | 'Verify' | 'Stop';
  state: TraceEvent['state'] | 'waiting';
  result?: string;
  reason?: string;
  tool?: string;
  duration?: number | null;
};

export function readSnapshot(data: Snapshot, last: Snapshot | null) {
  if (!data || !/^[a-f0-9-]{36}$/.test(data.run_id) || !Number.isSafeInteger(data.revision) ||
    !['running', 'waiting_for_user', 'completed', 'stopped'].includes(data.status) ||
    (data.goal !== undefined && !['review_session', 'record_mood', 'prepare_session', 'wave'].includes(data.goal)) ||
    !Array.isArray(data.events) || data.events.some((e, i) => e.id !== i + 1 || !Number.isSafeInteger(e.turn) || e.turn < 0 ||
      (e.tool != null && !['finish_reflection', 'generate_brief', 'prepare_check_in'].includes(e.tool)) ||
      (e.basis != null && !Object.hasOwn(reasons, e.basis)) ||
      (e.count != null && (!Number.isSafeInteger(e.count) || e.count < 0)) ||
      (e.choice !== null && !Object.hasOwn(decisions, e.choice)) ||
      (e.previous !== null && !Object.hasOwn(decisions, e.previous)) ||
      (e.outcome !== null && !Object.hasOwn(outcomes, e.outcome)))) {
    throw new Error('Invalid agent snapshot');
  }
  if (last && (last.run_id !== data.run_id || last.revision >= data.revision)) return last;
  return data;
}

function observation(event: TraceEvent, tool?: string) {
  const outcome = event.outcome;
  if (!outcome) return undefined;
  if (tool === 'read_review_state' && outcome.endsWith('_pending')) return 'Review still open';
  if (event.count != null) {
    if (outcome === 'wave_actions_found' || outcome === 'wave_reminders_found') {
      return `${event.count} ${event.count === 1 ? 'action' : 'actions'} checked`;
    }
    if (outcome === 'wave_memory_found') return `${event.count} saved ${event.count === 1 ? 'record' : 'records'}`;
    if (outcome === 'wave_multiple_matches') return `${event.count} matching actions`;
  }
  if (outcome === 'limited_ratings') return event.count === 1 ? 'Only one rated day' : 'Too few days to compare';
  const result = outcomes[outcome];
  if (event.count && ['history_found', 'topics_found', 'progress_found', 'comparable_ratings'].includes(outcome)) {
    const noun = result.toLowerCase();
    return `${event.count} ${event.count === 1 ? noun.slice(0, -1) : noun}`;
  }
  return result;
}

export function timeline(snapshot: Snapshot): Row[] {
  const rows: Row[] = [];
  let step: Row | undefined;

  for (const event of snapshot.events) {
    const { id, turn, choice, outcome } = event;
    const reason = event.basis ? reasons[event.basis] : undefined;
    if ((event.kind === 'decision' || event.kind === 'replan') && choice) {
      step = { id, turn, title: decisions[choice], state: event.state, reason,
        decision: event.kind === 'replan' ? 'Replan' : 'Decide' };
      rows.push(step);
    } else if (event.kind === 'tool_call' && choice) {
      if (!step || step.turn !== turn || step.tool) {
        step = { id, turn, title: decisions[choice], state: event.state, reason };
        rows.push(step);
      }
      step.tool = event.tool ?? choice;
      step.duration = event.elapsed_ms;
      step.state = event.state;
    } else if (event.kind === 'observation' && step?.turn === turn && outcome) {
      step.state = outcome === 'review_changed' ? 'abandoned' : event.state;
      step.result = observation(event, step.tool);
    } else if (event.kind === 'input' && outcome) {
      const context = event.count;
      rows.push({
        id, title: outcomes[outcome], label: 'Input', state: event.state,
        result: context ? `${context} earlier ${context === 1 ? 'message' : 'messages'} available` : undefined,
      });
    } else if (event.kind === 'verification' && outcome) {
      const waiting = outcome.endsWith('_pending');
      const waitingNow = waiting && event === snapshot.events.at(-1) && snapshot.status === 'waiting_for_user';
      if (waiting && !waitingNow && snapshot.goal !== 'wave') continue;
      if (step?.turn === turn && step.state === 'running') step.state = 'succeeded';
      const review = snapshot.goal === 'review_session' || snapshot.goal === undefined;
      rows.push({
        id, title: review && !waiting ? 'Review saved' : outcomes[outcome],
        label: waiting ? 'Wait' : 'Verify', state: waitingNow ? 'waiting' : 'succeeded',
        result: review && !waiting && step?.result !== outcomes[outcome] ? outcomes[outcome] : undefined,
      });
    } else if (event.kind === 'stop' && outcome) {
      if (step?.state === 'running') step.state = 'failed';
      rows.push({ id, title: outcomes[outcome], label: 'Stop', state: 'failed' });
    }
  }
  return rows;
}
