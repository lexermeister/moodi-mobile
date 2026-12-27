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
  destination?: WaveDestination | null;
  action_id?: string | null;
};
export type WaveOffer = {
  id: string;
  kind: 'mood_consent' | 'note_consent' | 'confirm' | 'outcome' | 'action' | 'reminder' | 'open';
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

export type WaveCrisis = { kind: 'self_harm' | 'urgent_self_harm'; acknowledgment: string; question?: string | null };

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
  /** The text shows or draws on saved records. */
  recalled?: boolean;
  failed?: boolean;
  support?: WaveCrisis | null;
};

/** A check-in open in the chat. One at a time, and its answers stay on the device until it saves them itself. */
export type WaveTool = {
  kind: 'mood' | 'practice' | 'todo';
  actionId: string;
  /** What it is called once it steps aside. */
  title?: string;
  /** The day it is about. A to-do that does not repeat has none. */
  day?: string | null;
  /** The person went on talking, so it waits as one row. */
  folded?: boolean;
  /** Counts each time it was opened or picked up again. */
  opened: number;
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
  support?: WaveCrisis | null;
  /** From saved records, which can change or be deleted later, so this text is never sent back. */
  recalled?: boolean;
  /** The reminder this opening is about. Its guided screen opens for the same day. */
  reminder?: WaveReminderRef;
  /** The check-in that lives at this message. `text` is what Moodi opened it with. */
  tool?: WaveTool;
  /** An answer given to a check-in. It belongs to that entry, so it is never sent as chat. */
  checkIn?: boolean;
  /** Already on screen as part of a check-in, so it does not arrive again. */
  seen?: boolean;
};
export type WaveLine = Omit<WaveMessage, 'id' | 'tool'>;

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
const recalledText = 'Moodi used saved records here.';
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
  return messages.filter(item => !item.failed && !item.checkIn && item.text)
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
  // The next words start a new run. The open question, or what Moodi knows was saved, changed outside this one.
  let moved = false;
  const listeners = new Set<() => void>();

  function update(values: Partial<WaveConversationState>) {
    state = { ...state, ...values };
    listeners.forEach(notify => notify());
  }
  const newMessageId = () => `m${++messageCount}`;
  const openTool = () => state.messages.find(item => item.tool);
  function show(messages: WaveMessage[]) {
    const extra = messages.length - messageLimit;
    update({ messages: extra > 0 ? messages.filter((item, index) => index >= extra || item.tool) : messages });
  }
  /** A reply that was on its way when a check-in opened goes above it. The check-in is the question now. */
  function append(message: Omit<WaveMessage, 'id'>) {
    const open = state.messages.findIndex(item => item.tool && !item.tool.folded);
    const at = open < 0 ? state.messages.length : open;
    show([...state.messages.slice(0, at), { id: newMessageId(), ...message }, ...state.messages.slice(at)]);
  }
  function fold() {
    const current = openTool();
    if (!current?.tool || current.tool.folded) return;
    update({ messages: state.messages.map(item => item.tool ? { ...item, tool: { ...item.tool, folded: true } } : item) });
  }
  function clear(archived: boolean) {
    clearTimeout(idleTimer);
    idleDeadline = undefined;
    failed = null;
    if (run) onForget?.(run.id);
    run = null;
    moved = false;
    // Moodi can archive the talk around an unfinished check-in. Only a reset takes the check-in too.
    update({ messages: archived ? state.messages.filter(item => item.tool) : [], archived });
  }
  /** The server may have asked something that never arrived here. Keep the words, and answer in a new run. */
  function leaveRun() {
    if (run) onForget?.(run.id);
    run = null;
    update({ messages: state.messages.filter(item => !item.failed)
      .map(item => ({ ...item, offer: null, destination: null, canSkip: false })) });
  }
  function archiveIfIdle() {
    if (active || openTool() || !idleDeadline || now() < idleDeadline) return false;
    clear(true);
    return true;
  }
  function scheduleArchive(archiveAfter?: string | null) {
    const deadline = archiveAfter ? Date.parse(archiveAfter) : NaN;
    idleDeadline = Number.isFinite(deadline) ? deadline : now() + idleTimeoutMs;
    function check() {
      if (!archiveIfIdle() && idleDeadline && !active && !openTool()) {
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
        time_zone: turn.timeZone || timeZone(), guided_mood: true,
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
        canSkip: reply.waiting && reply.can_skip, failed: reply.failed, recalled: reply.recalled, support: reply.support });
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

  /** Puts the check-in's own lines in its place. Without any, only what Moodi opened with stays. */
  function endTool(id: string, lines?: WaveLine[]) {
    const at = state.messages.findIndex(item => item.id === id && item.tool);
    if (at < 0) return;
    const { text } = state.messages[at];
    const kept: WaveMessage[] = lines ? lines.map(line => ({ id: newMessageId(), ...line }))
      : text ? [{ id: newMessageId(), role: 'assistant', text, seen: true }] : [];
    if (lines?.some(line => line.receipt)) moved = true;
    show([...state.messages.slice(0, at), ...kept, ...state.messages.slice(at + 1)]);
    if (!active) scheduleArchive();
  }

  /** The guided question itself replaces the short transition from conversational mood consent.
   * Keep a real explanatory message, or a destination that has not opened yet. */
  function withoutMoodTransition(tool: Pick<WaveTool, 'kind' | 'actionId'>): WaveMessage[] {
    const last = state.messages.at(-1);
    return tool.kind === 'mood' && last?.destination === 'mood' && last.actionId === tool.actionId &&
      !last.offer && !last.draft && !last.receipt && !last.reminder &&
      (last.text === 'Let’s check in.' || last.text === 'Let’s check in. You can review what you shared before saving.')
      ? state.messages.slice(0, -1) : state.messages;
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
      // A tap answers the question it belongs to. Anything else after a check-in is a new one.
      if (moved && !turn.cancel && !turn.choice) {
        if (run) onForget?.(run.id);
        run = null;
      }
      moved = false;
      fold();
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
      fold();
      return Boolean(await deliver({ message: 'Open reminder', reminder, quiet: true }, history(state.messages)));
    },
    /** Sends the failed turn again in place. Words already on screen stay as they are. */
    async retry(): Promise<WaveReply | undefined> {
      if (active || archiveIfIdle() || !failed) return;
      const { turn, history: context, sequence } = failed;
      const at = state.messages.findLastIndex(item => item.failed);
      update({ messages: state.messages.filter((_, index) => index !== at) });
      return deliver(turn, context, sequence);
    },
    /** Opens a check-in as the newest turn, after the words someone tapped for it. Returns where it lives. */
    startTool(tool: Pick<WaveTool, 'kind' | 'actionId'>, words?: string): string {
      archiveIfIdle();
      clearTimeout(idleTimer);
      // A reminder's own run knows which day it is about, so an answer typed instead still counts for that day.
      if (!state.messages.at(-1)?.reminder) moved = true;
      if (composed && state.draft === composed) update({ draft: '' });
      composed = '';
      failed = null;
      const id = newMessageId();
      show([...withoutMoodTransition(tool).filter(item => !item.tool),
        ...(words ? [{ id: newMessageId(), role: 'user' as const, text: words }] : []),
        { id, role: 'assistant', text: '', tool: { ...tool, opened: 1 } }]);
      return id;
    },
    /** What Moodi asks as the check-in opens, its name for later and the day it is about. */
    describeTool(id: string, { text, title, day }: { text: string; title: string; day: string | null }) {
      const current = state.messages.find(item => item.id === id);
      if (!current?.tool || (current.text === text && current.tool.title === title && current.tool.day === day)) return;
      update({ messages: state.messages.map(item => item.id === id && item.tool ? { ...item, text, tool: { ...item.tool, title, day } } : item) });
    },
    /** Brings a waiting check-in back as the newest turn. */
    resumeTool(id: string, words?: string) {
      const current = state.messages.find(item => item.id === id);
      if (!current?.tool) return;
      const { folded, opened } = current.tool;
      const next = { ...current, tool: { ...current.tool, folded: false, opened: opened + 1 } };
      show([...withoutMoodTransition(current.tool).filter(item => item !== current),
        ...(words && folded ? [{ id: newMessageId(), role: 'user' as const, text: words }] : []), next]);
    },
    foldTool: fold,
    endTool,
    /** Whatever check-in is open gives way to something else. */
    closeTool() {
      const open = openTool();
      if (open) endTool(open.id);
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
