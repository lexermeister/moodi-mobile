import { randomUUID } from 'expo-crypto';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { clearWaveTrace, publishWaveTrace, showAgentSample } from '../agent/inspectSession';
import { moodiFetch, workspaceApiUrl } from '../demo/workspaceSession';
import { createWaveConversation, type WaveReminderRef, type WaveTurn } from './waveConversation';
import { waveEndpoint } from './waveTransport';

function waveBase() {
  return showAgentSample() ? '/api/demo/agent/wave' : waveEndpoint(workspaceApiUrl(), process.env.EXPO_PUBLIC_API_URL);
}

function createChat() {
  return createWaveConversation({
    newId: randomUUID, onRunning: publishWaveTrace, onForget: clearWaveTrace,
    post: (runId, body, signal) => moodiFetch(`${waveBase()}/${runId}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify(body),
    }),
  });
}

export function useWaveConversation() {
  const inspector = showAgentSample();
  const base = waveBase();
  const [chat] = useState(createChat);
  const state = useSyncExternalStore(chat.subscribe, chat.get, chat.get);
  const [probed, setProbed] = useState<{ base: string; available: boolean }>();
  const checked = probed && probed.base === base ? probed : undefined;
  // Until the first answer arrives the chat is neither offered nor called unavailable.
  const status = inspector || checked?.available ? 'ready' : !base || checked ? 'offline' : 'checking';

  const probe = useRef<AbortController | null>(null);
  const refreshAvailability = useCallback(async () => {
    probe.current?.abort();
    if (inspector || !base) return inspector;
    const controller = new AbortController();
    probe.current = controller;
    let available = false;
    try {
      const response = await moodiFetch(base + '/availability', { signal: controller.signal });
      available = response.ok && (await response.json()).available === true;
    } catch { /* No answer means the chat is not available. The guided tools still work. */ }
    if (!controller.signal.aborted) setProbed({ base, available });
    return available;
  }, [base, inspector]);
  useEffect(() => {
    const timer = setTimeout(() => { void refreshAvailability(); }, 0);
    return () => { clearTimeout(timer); probe.current?.abort(); };
  }, [refreshAvailability]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', value => {
      if (value === 'active') chat.archiveIfIdle();
    });
    return () => { subscription.remove(); chat.dispose(); };
  }, [chat]);

  return { ...state, status, available: status === 'ready', refreshAvailability, setDraft: chat.setDraft, reset: chat.reset,
    startTool: chat.startTool, describeTool: chat.describeTool, resumeTool: chat.resumeTool, foldTool: chat.foldTool,
    endTool: chat.endTool, closeTool: chat.closeTool,
    // Someone can type faster than the first check. If the chat is off after all, their words stay with “Try again”.
    send: async (turn: WaveTurn) => status === 'offline' ? undefined : chat.send(turn),
    // A notification can open Moodi before the first check has answered.
    openReminder: async (reminder: WaveReminderRef) =>
      (status === 'ready' || await refreshAvailability()) && chat.openReminder(reminder),
    retry() {
      if (status === 'offline') void refreshAvailability();
      return chat.retry();
    } };
}
