import { useCallback, useEffect, useRef, useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { clearWaveTrace, publishWaveTrace, showAgentSample } from '../agent/inspectSession';
import { moodiFetch, workspaceApiUrl } from '../demo/workspaceSession';
import { waveEndpoint } from './waveTransport';

const messageLimit = 50;
type Message = { id: string; role: 'user' | 'assistant'; text: string };

export type WaveReply = {
  message: string;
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
  const active = useRef<AbortController | null>(null);
  const conversation = useRef<{ id: string; sequence: number } | null>(null);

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
  useEffect(() => () => { active.current?.abort(); active.current = null; }, []);

  function append(message: Message) {
    setMessages(current => [...current, message].slice(-messageLimit));
  }

  function reset() {
    active.current?.abort();
    active.current = null;
    if (conversation.current) clearWaveTrace(conversation.current.id);
    conversation.current = null;
    setMessages([]);
    setBusy(false);
    setCanSkip(false);
  }

  async function send(message: string, cancel: boolean, activityActionId?: string, timeZone?: string): Promise<WaveReply | undefined> {
    if (!message || active.current || !available || !base) return;
    const run = conversation.current ??= { id: randomUUID(), sequence: 0 };
    const sequence = ++run.sequence;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    if (!activityActionId) append({ id: `${sequence}:user`, role: 'user', text: message });
    publishWaveTrace(run.id, true);
    try {
      const response = await moodiFetch(base + '/' + run.id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          sequence, message, cancel, activity_action_id: activityActionId,
          history: messages.map(({ role, text }) => ({ role, text: text.slice(0, 1500) })),
          time_zone: timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        }),
      });
      if (!response.ok) throw new Error('Wave request failed');
      const reply: WaveReply = await response.json();
      if (active.current !== controller) return;
      setCanSkip(reply.waiting && reply.can_skip);
      append({ id: `${sequence}:assistant`, role: 'assistant', text: reply.message });
      return reply;
    } catch {
      if (active.current !== controller) return;
      append({ id: `${sequence}:assistant`, role: 'assistant', text: 'I couldn’t finish that. Try again.' });
    } finally {
      if (active.current === controller) {
        publishWaveTrace(run.id, false);
        active.current = null;
        setBusy(false);
      }
    }
  }

  return { available, refreshAvailability, messages, busy, canSkip, send, reset };
}
