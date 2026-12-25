import type { ActionKind } from '@/ui/ActionIcon';
import type { WaveReceipt } from './waveReceipt';

export type WaveChoice = {
  id: string;
  label: string;
  role: 'accept' | 'option' | 'decline';
  kind?: ActionKind | null;
  /** Opens a guided screen on this device. It is never sent back. */
  destination?: 'practice' | null;
  action_id?: string | null;
};
export type WaveOffer = {
  id: string;
  kind: 'mood_consent' | 'mood_details' | 'outcome' | 'report_details' | 'action';
  choices: WaveChoice[];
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
  receipt?: WaveReceipt | null;
  failed?: boolean;
};

export type WaveMessage = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  offer?: WaveOffer | null;
  receipt?: WaveReceipt | null;
  destination?: WaveDestination | null;
  actionId?: string | null;
  canSkip?: boolean;
  failed?: boolean;
};

export type WaveTurn = {
  message: string;
  cancel?: boolean;
  choice?: { offer_id: string; choice_id: string };
  activityActionId?: string;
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
const failureText = 'I couldn’t finish that. Try again.';
const empty: WaveConversationState = { messages: [], busy: false, archived: false, draft: '' };

async function readAnswer(response: Response): Promise<Answer> {
  if (response.ok) return { reply: await response.json() };
  const detail = response.status === 409 ? (await response.json().catch(() => null))?.detail : null;
  if (detail?.code === 'wave_chat_archived') return 'archived';
  if (detail?.code === 'wave_turn_handled' && detail.reply) return { reply: detail.reply, handled: true };
  throw new Error('Wave request failed');
}

function history(messages: WaveMessage[]): HistoryItem[] {
  return messages.filter(item => !item.failed).map(({ role, text }) => ({ role, text: text.slice(0, 1500) }));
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

    async function request(items: HistoryItem[], sameTurn?: number) {
      sequence = sameTurn ?? ++current.sequence;
      onRunning?.(current.id, true);
      return readAnswer(await post(current.id, {
        sequence, message: turn.message, cancel: turn.cancel ?? false, choice: turn.choice,
        activity_action_id: turn.activityActionId, history: items,
        time_zone: turn.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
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
      archiveAfter = reply.archive_after;
      if (reply.failed) failed = { turn, history: context };
      append({ role: 'assistant', text: reply.message, offer: reply.offer,
        receipt: reply.receipt, destination: reply.destination, actionId: reply.action_id,
        canSkip: reply.waiting && reply.can_skip, failed: reply.failed });
      return reply;
    } catch {
      if (active !== controller) return;
      failed = { turn, history: context, sequence };
      append({ role: 'assistant', text: failureText, failed: true });
    } finally {
      if (active === controller) {
        active = null;
        update({ busy: false });
        if (run === current) {
          onRunning?.(current.id, false);
          scheduleArchive(archiveAfter);
        }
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
      const context = history(state.messages);
      if (!turn.quiet) append({ role: 'user', text: turn.message });
      return deliver(turn, context);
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
