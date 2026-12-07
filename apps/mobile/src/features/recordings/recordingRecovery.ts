import type { RecordingMetadata } from './recordingMetadata';

export const noSpeechDetail = 'No speech was detected in the recording';

export function recordingRecovery(recording: RecordingMetadata) {
  if (recording.processingStatus !== 'failed') return null;
  if (recording.failedStage === 'no_speech' ||
      (recording.failedStage === 'transcription' && recording.processingError === noSpeechDetail)) {
    return {
      action: 'record' as const,
      title: 'No speech detected',
      message: 'I couldn’t hear any speech in this recording. You can listen back or record again.',
    };
  }
  if (recording.failedStage === 'upload_rejected') {
    return {
      action: 'record' as const,
      title: 'Upload failed',
      message: `I couldn’t upload this recording. ${recording.processingError ?? 'Try recording again.'}`,
    };
  }
  if (recording.failedStage === 'upload') {
    return {
      action: 'upload' as const,
      title: 'Upload failed',
      message: 'I saved your recording on this device. I couldn’t upload it yet.',
    };
  }
  return null;
}
