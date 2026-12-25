import { useCallback, useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { AppState } from 'react-native';
import { clearWaveTrace, publishWaveTrace, showAgentSample } from '../agent/inspectSession';
import { moodiFetch, workspaceApiUrl } from '../demo/workspaceSession';
import { waveEndpoint } from './waveTransport';

const messageLimit = 50;
const idleTimeoutMs = 5 * 60 * 1000;

async function isArchivedResponse(response: Response) {
  if (response.status !== 409) return false;
  const data = await response.clone().json().catch(() => null);
  return data?.detail?.code === 'wave_chat_archived';
}
type Message = { id: string; role: 'user' | 'assistant'; text: string };

export type WaveReply = {
  message: string;
  archive_after?: string | null;
  waiting: boolean;
  changed: boolean;
  can_skip: boolean;
  destination: 'recording' | 'review' | 'brief' | 'reminders' | 'mood' | 'activity' | 'practice' | 'todo' | null;
  action_id: string | null;
};

export function useWaveConversation() {
  const inspector = showAgentSample();
  const base = inspector ? '/api/demo/agent/wave' : waveEndpoint(workspaceApiUrl(), process.env.EXPO_PUBLIC_API_URL);
  const [availableBase, setAvailableBase] = useState<string>();
  const available = inspector || (base !== undefined && availableBase === base);
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [canSkip, setCanSkip] = useState(false);
  const [archived, setArchived] = useState(false);
  const active = useRef<AbortController | null>(null);
  const conversation = useRef<{ id: string; sequence: number } | null>(null);
  const idleDeadline = useRef<number | undefined>(undefined);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const probe = useRef<AbortController | null>(null);
  const refreshAvailability = useCallback(async () => {
    probe.current?.abort();
    if (inspector || !base) return;
    const controller = new AbortController();
    probe.current = controller;
    try {
      const response = await moodiFetch(base + '/availability', { signal: controller.signal });
      const value = response.ok && (await response.json()).available === true;
      if (!controller.signal.aborted) setAvailableBase(value ? base : undefined);
    } catch {
      if (!controller.signal.aborted) setAvailableBase(undefined);
    }
  }, [base, inspector]);
  useEffect(() => {
    const timer = setTimeout(() => { void refreshAvailability(); }, 0);
    return () => { clearTimeout(timer); probe.current?.abort(); };
  }, [refreshAvailability]);
  const clearConversation = useCallback((wasArchived: boolean) => {
    clearTimeout(idleTimer.current);
    idleDeadline.current = undefined;
    if (conversation.current) clearWaveTrace(conversation.current.id);
    conversation.current = null;
    setMessages([]);
    setCanSkip(false);
    setArchived(wasArchived);
  }, []);

  const archiveIfIdle = useCallback(() => {
    if (active.current || !idleDeadline.current || Date.now() < idleDeadline.current) return false;
    clearConversation(true);
    return true;
  }, [clearConversation]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') archiveIfIdle();
    });
    return () => {
      subscription.remove();
      active.current?.abort();
      active.current = null;
      clearTimeout(idleTimer.current);
    };
  }, [archiveIfIdle]);

  function scheduleArchive(archiveAfter?: string | null) {
    const deadline = archiveAfter ? Date.parse(archiveAfter) : NaN;
    idleDeadline.current = Number.isFinite(deadline) ? deadline : Date.now() + idleTimeoutMs;
    function check() {
      if (!archiveIfIdle() && idleDeadline.current && !active.current) {
        idleTimer.current = setTimeout(check, Math.max(1, idleDeadline.current - Date.now()));
      }
    }
    check();
  }

  function append(message: Message) {
    setMessages(current => [...current, message].slice(-messageLimit));
  }

  function reset() {
    active.current?.abort();
    active.current = null;
    clearConversation(false);
    setBusy(false);
  }

  async function send(message: string, cancel: boolean, activityActionId?: string, timeZone?: string): Promise<WaveReply | undefined> {
    if (!message || active.current || !available || !base) return;
    const expired = archiveIfIdle();
    if (cancel && expired) return;
    clearTimeout(idleTimer.current);
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    let run = conversation.current ??= { id: randomUUID(), sequence: 0 };
    let archiveAfter: string | null | undefined;

    function request(history: Message[]) {
      const sequence = ++run.sequence;
      if (!activityActionId) append({ id: `${sequence}:user`, role: 'user', text: message });
      publishWaveTrace(run.id, true);
      return moodiFetch(base + '/' + run.id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          sequence, message, cancel, activity_action_id: activityActionId,
          history: history.map(({ role, text }) => ({ role, text: text.slice(0, 1500) })),
          time_zone: timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        }),
      });
    }

    try {
      let response = await request(expired ? [] : messages);
      if (await isArchivedResponse(response)) {
        if (active.current !== controller) return;
        publishWaveTrace(run.id, false);
        clearConversation(true);
        if (cancel) return;
        run = conversation.current = { id: randomUUID(), sequence: 0 };
        response = await request([]);
      }
      if (!response.ok) throw new Error('Wave request failed');
      const reply: WaveReply = await response.json();
      if (active.current !== controller) return;
      archiveAfter = reply.archive_after;
      setCanSkip(reply.waiting && reply.can_skip);
      append({ id: `${run.sequence}:assistant`, role: 'assistant', text: reply.message });
      return reply;
    } catch {
      if (active.current !== controller) return;
      append({ id: `${run.sequence}:assistant`, role: 'assistant', text: 'I couldn’t finish that. Try again.' });
    } finally {
      if (active.current === controller) {
        active.current = null;
        setBusy(false);
        if (conversation.current === run) {
          publishWaveTrace(run.id, false);
          scheduleArchive(archiveAfter);
        }
      }
    }
  }

  return { available, refreshAvailability, messages, busy, canSkip, archived, send, reset };
}
