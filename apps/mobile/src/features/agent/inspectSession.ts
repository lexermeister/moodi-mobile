import type { RecordingMetadata } from '../recordings/recordingMetadata';

// The desktop inspector has no runtime or network dependency on native.
export function useInspectorSource(recording: RecordingMetadata | undefined, reviewing = false) {}

export function showAgentSample() {
  return false;
}
