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
const current = () => sources.get(true) ?? sources.get(false) ?? '';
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
    sources.set(reviewing, value);
    listeners.forEach(notify => notify());
    return () => {
      sources.delete(reviewing);
      listeners.forEach(notify => notify());
    };
  }, [reviewing, value]);
}

export { agentInspectorEnabled as showAgentSample };
