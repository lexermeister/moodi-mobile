import type { RecordingMetadata } from '../recordings/recordingMetadata';

// The desktop inspector has no runtime or network dependency on native.
export function useInspectorSource(recording: RecordingMetadata | undefined, reviewing = false) {}

export function showAgentSample() {
  return false;
}

export function useCheckInTrace(actionId: string, entryId: string) {}

export function useBriefTrace(recordingId: string | null, generating: boolean, briefId?: string) {}

export function publishWaveTrace(runId: string, running: boolean) {}

export function clearWaveTrace(runId: string) {}
