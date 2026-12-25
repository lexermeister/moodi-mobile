import { useEffect, useSyncExternalStore } from 'react';
import { agentInspectorEnabled } from '../demo/workspaceSession';
import type { RecordingMetadata } from '../recordings/recordingMetadata';

// Only publish a sample reference across the phone frame boundary. No recordings or text.
const listeners = new Set<() => void>();
const sources = new Map<boolean, string>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
};
let activeGoal = '';
const current = () => activeGoal.startsWith('wave/') ? activeGoal : sources.get(false) === 'hidden' && !sources.get(true)
  ? 'hidden' : activeGoal || sources.get(true) || sources.get(false) || '';
const notify = () => listeners.forEach(listener => listener());

export function useCheckInTrace(actionId: string, entryId: string) {
  useEffect(() => {
    if (!agentInspectorEnabled()) return;
    // Keep the last saved check-in visible when the phone returns to Today.
    activeGoal = `check-ins/${actionId}/${entryId}`;
    notify();
  }, [actionId, entryId]);
}

export function useBriefTrace(recordingId: string | null, generating: boolean, briefId?: string) {
  const value = !recordingId ? 'hidden' : generating ? 'briefs/' + recordingId :
    briefId ? 'briefs/' + recordingId + '?brief_id=' + encodeURIComponent(briefId) : 'brief-idle';
  useEffect(() => {
    if (!agentInspectorEnabled()) return;
    activeGoal = value;
    notify();
    return () => {
      if (activeGoal === value) activeGoal = '';
      notify();
    };
  }, [value]);
}
const empty = () => '';

export function useInspectorSample() {
  return useSyncExternalStore(subscribe, current, empty);
}

export function useInspectorSource(recording: RecordingMetadata | undefined, reviewing = false) {
  const insights = recording?.sessionInsights;
  const value = !recording ? 'idle' : !recording.demoCase ? 'hidden'
    : recording.processingStatus === 'failed' || insights?.result.status === 'insufficient_source' ? 'failed'
    : insights?.draft_id && recording.processingStatus === 'completed'
      ? JSON.stringify({ recording_id: insights.recording_id, draft_id: insights.draft_id,
          source_version: insights.source_version })
      : 'preparing';
  useEffect(() => {
    if (!agentInspectorEnabled()) return;
    activeGoal = '';
    sources.set(reviewing, value);
    listeners.forEach(notify => notify());
    return () => {
      sources.delete(reviewing);
      listeners.forEach(notify => notify());
    };
  }, [reviewing, value]);
}

export { agentInspectorEnabled as showAgentSample };

let pendingWave = '';

export function isWaveSending(target: string) {
  return pendingWave === target;
}

export function publishWaveTrace(runId: string, running: boolean) {
  if (!agentInspectorEnabled()) return;
  const target = 'wave/' + runId;
  if (running) {
    activeGoal = target;
    pendingWave = target;
  } else if (pendingWave === target) {
    pendingWave = '';
  }
  notify();
  window.dispatchEvent(new Event('moodi:agent-update'));
}

export function clearWaveTrace(runId: string) {
  const target = 'wave/' + runId;
  if (pendingWave === target) pendingWave = '';
  if (activeGoal !== target) return;
  activeGoal = '';
  notify();
}
