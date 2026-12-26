import type { ActionKind } from '@/ui/ActionIcon';
import { formatMoodOpening } from '../actions/moodPreparationDomain.ts';
import type { WaveReceipt } from './waveReceipt';

/** Names the reminder someone opened. The server reads what it says, so no words from it are sent. */
export type WaveReminderRef = {
  kind: 'check_in' | 'todo' | 'activity' | 'practice' | 'session';
  reminder_id: string;
  action_id?: string;
  local_date?: string;
  time_zone?: string;
};
export type WaveChoice = {
  id: string;
  label: string;
  role: 'accept' | 'option' | 'decline';
  kind?: ActionKind | null;
  /** Opens a guided screen on this device. It is never sent back. */
  destination?: ActionKind | 'brief' | null;
  action_id?: string | null;
};
export type WaveOffer = {
  id: string;
  kind: 'mood_consent' | 'note_consent' | 'confirm' | 'outcome' | 'action' | 'reminder';
  choices: WaveChoice[];
};
/** What a yes would save. Nothing in it is stored yet. */
export type WaveDraft = {
  kind: ActionKind | 'note';
  title: string;
  day: string;
  lines: { label: string; value: string }[];
};
export type WaveDestination = 'recording' | 'review' | 'brief' | 'reminders' | ActionKind;

export type WaveReply = {
  message: string;
  archive_after?: string | null;
  waiting: boolean;
  changed: boolean;
  can_skip: boolean;
  destination: WaveDestination | null;
  action_id: string | null;
  offer?: WaveOffer | null;
  draft?: WaveDraft | null;
  /** The next message is the text of a note. This is what it says so far. */
  compose?: string | null;
  receipt?: WaveReceipt | null;
  /** The saved records this reply shows. */
  sources?: string[];
  failed?: boolean;
};

export type WaveMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  offer?: WaveOffer | null;
  draft?: WaveDraft | null;
  /** The message box is for the text of a note. */
  writing?: boolean;
  receipt?: WaveReceipt | null;
  destination?: WaveDestination | null;
  actionId?: string | null;
  canSkip?: boolean;
  failed?: boolean;
  /** Shows saved records. They can change or be deleted later, so this text is never sent back. */
  recalled?: boolean;
  /** The reminder this opening is about. Its guided screen opens for the same day. */
  reminder?: WaveReminderRef;
};

export type WaveTurn = {
  message: string;
  cancel?: boolean;
  choice?: { offer_id: string; choice_id: string };
  activityActionId?: string;
  reminder?: WaveReminderRef;
  timeZone?: string;
  /** Moodi speaks first, so no words are shown as the person's own. */
  quiet?: boolean;
};

export type WaveConversationState = { messages: WaveMessage[]; busy: boolean; archived: boolean; draft: string };
type HistoryItem = { role: WaveMessage['role']; text: string };
type Run = { id: string; sequence: number };
type Answer = { reply: WaveReply; handled?: boolean } | 'archived';

const messageLimit = 50;
const idleTimeoutMs = 5 * 60 * 1000;
// No model runs for a reminder. After this the guided screen is the quicker way in.
const reminderTimeoutMs = 6_000;
const recalledText = 'Moodi showed saved records here.';
const failureText = 'I couldn’t finish that. Try again.';
const empty: WaveConversationState = { messages: [], busy: false, archived: false, draft: '' };

async function readAnswer(response: Response): Promise<Answer> {
  if (response.ok) return { reply: await response.json() };
  const detail = response.status === 409 ? (await response.json().catch(() => null))?.detail : null;
  if (detail?.code === 'wave_chat_archived') return 'archived';
  if (detail?.code === 'wave_turn_handled' && detail.reply) return { reply: detail.reply, handled: true };
  throw new Error('Wave request failed');
}

function timeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

function history(messages: WaveMessage[]): HistoryItem[] {
  return messages.filter(item => !item.failed)
    .map(({ role, text, recalled }) => ({ role, text: recalled ? recalledText : text.slice(0, 1500) }));
}

/** One chat and its turns. It holds no React or transport code, so retries and archiving can be tested directly. */
export function createWaveConversation({ post, newId, now = Date.now, onRunning, onForget }: {
  post: (runId: string, body: object, signal: AbortSignal) => Promise<Response>;
  newId: () => string;
  now?: () => number;
  onRunning?: (runId: string, running: boolean) => void;
  onForget?: (runId: string) => void;
}) {
  let state = empty;
  let active: AbortController | null = null;
  let run: Run | null = null;
  // The turn behind "Try again". With a sequence, the server may already have handled it.
  let failed: { turn: WaveTurn; history: HistoryItem[]; sequence?: number } | null = null;
  let messageCount = 0;
  // Note text Moodi put in the message box. Anything the person typed there is theirs to keep.
  let composed = '';
  let idleDeadline: number | undefined;
  let idleTimer: ReturnType<typeof setTimeout> | undefined;
  const listeners = new Set<() => void>();

  function update(values: Partial<WaveConversationState>) {
    state = { ...state, ...values };
    listeners.forEach(notify => notify());
  }
  function append(message: Omit<WaveMessage, 'id'>) {
    update({ messages: [...state.messages, { id: `m${++messageCount}`, ...message }].slice(-messageLimit) });
  }
  function clear(archived: boolean) {
    clearTimeout(idleTimer);
    idleDeadline = undefined;
    failed = null;
    if (run) onForget?.(run.id);
    run = null;
    update({ messages: [], archived });
  }
  /** The server may have asked something that never arrived here. Keep the words, and answer in a new run. */
  function leaveRun() {
    if (run) onForget?.(run.id);
    run = null;
    update({ messages: state.messages.filter(item => !item.failed)
      .map(item => ({ ...item, offer: null, destination: null, canSkip: false })) });
  }
  function archiveIfIdle() {
    if (active || !idleDeadline || now() < idleDeadline) return false;
    clear(true);
    return true;
  }
  function scheduleArchive(archiveAfter?: string | null) {
    const deadline = archiveAfter ? Date.parse(archiveAfter) : NaN;
    idleDeadline = Number.isFinite(deadline) ? deadline : now() + idleTimeoutMs;
    function check() {
      if (!archiveIfIdle() && idleDeadline && !active) {
        idleTimer = setTimeout(check, Math.max(1, idleDeadline - now()));
      }
    }
    check();
  }

  async function deliver(turn: WaveTurn, context: HistoryItem[], repeated?: number): Promise<WaveReply | undefined> {
    const controller = new AbortController();
    active = controller;
    failed = null;
    clearTimeout(idleTimer);
    update({ busy: true });
    let current = run ??= { id: newId(), sequence: 0 };
    let sequence = 0;
    let archiveAfter: string | null | undefined;
    const limit = turn.reminder ? setTimeout(() => controller.abort(), reminderTimeoutMs) : undefined;

    async function request(items: HistoryItem[], sameTurn?: number) {
      sequence = sameTurn ?? ++current.sequence;
      onRunning?.(current.id, true);
      return readAnswer(await post(current.id, {
        sequence, message: turn.message, cancel: turn.cancel ?? false, choice: turn.choice,
        activity_action_id: turn.activityActionId, reminder: turn.reminder, history: items,
        time_zone: turn.timeZone || timeZone(),
      }, controller.signal));
    }

    try {
      let answer = await request(context, repeated);
      if (active !== controller) return;
      if (answer === 'archived') {
        onRunning?.(current.id, false);
        clear(true);
        // The question behind a choice has gone with the chat. Only new words start another one.
        if (turn.cancel || turn.choice) return;
        context = [];
        current = run = { id: newId(), sequence: 0 };
        if (!turn.quiet) append({ role: 'user', text: turn.message });
        answer = await request([]);
      } else if (answer.handled && answer.reply.failed) {
        // That attempt reached Moodi and failed there, so this one needs a turn of its own.
        answer = await request(context);
      }
      if (active !== controller) return;
      if (answer === 'archived') throw new Error('Wave request failed');
      const { reply } = answer;
      if (turn.reminder && reply.failed) throw new Error('Wave request failed');
      archiveAfter = reply.archive_after;
      if (reply.failed) failed = { turn, history: context };
      const writing = typeof reply.compose === 'string';
      if (reply.compose && !state.draft.trim()) {
        composed = reply.compose;
        update({ draft: composed });
      }
      append({ role: 'assistant', reminder: turn.reminder, offer: reply.offer, draft: reply.draft, writing,
        text: turn.reminder ? formatMoodOpening(reply.message, turn.reminder.time_zone ?? timeZone()) : reply.message,
        receipt: reply.receipt, destination: reply.destination, actionId: reply.action_id,
        canSkip: reply.waiting && reply.can_skip, failed: reply.failed, recalled: Boolean(reply.sources?.length) });
      return reply;
    } catch {
      if (active !== controller) return;
      if (turn.reminder) { leaveRun(); return; }
      failed = { turn, history: context, sequence };
      append({ role: 'assistant', text: failureText, failed: true });
    } finally {
      clearTimeout(limit);
      if (active === controller) {
        active = null;
        update({ busy: false });
        if (run === current) {
          onRunning?.(current.id, false);
          scheduleArchive(archiveAfter);
        } else if (state.messages.length) scheduleArchive();
      }
    }
  }

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    setDraft: (draft: string) => update({ draft }),
    archiveIfIdle,
    async send(turn: WaveTurn): Promise<WaveReply | undefined> {
      if (!turn.message || active) return;
      const expired = archiveIfIdle();
      if (expired && (turn.cancel || turn.choice)) return;
      if (composed && (turn.cancel || turn.choice) && state.draft === composed) update({ draft: '' });
      composed = '';
      const context = history(state.messages);
      if (!turn.quiet) append({ role: 'user', text: turn.message });
      return deliver(turn, context);
    },
    /** Moodi picks up a reminder. False means nothing was shown, so the guided screen should open instead. */
    async openReminder(reminder: WaveReminderRef): Promise<boolean> {
      if (active) return false;
      archiveIfIdle();
      const last = state.messages.at(-1);
      if (last?.offer && last.reminder?.reminder_id === reminder.reminder_id) return true;
      return Boolean(await deliver({ message: 'Open reminder', reminder, quiet: true }, history(state.messages)));
    },
    /** Sends the failed turn again in place. Words already on screen stay as they are. */
    async retry(): Promise<WaveReply | undefined> {
      if (active || archiveIfIdle() || !failed) return;
      const { turn, history: context, sequence } = failed;
      update({ messages: state.messages.slice(0, -1) });
      return deliver(turn, context, sequence);
    },
    reset() {
      active?.abort();
      active = null;
      clear(false);
      update({ busy: false, draft: '' });
    },
    dispose() {
      active?.abort();
      active = null;
      clearTimeout(idleTimer);
    },
  };
}
