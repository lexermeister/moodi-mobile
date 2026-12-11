import type { RecordingMetadata } from './recordingMetadata';

export const noSpeechDetail = 'No speech was detected in the recording';
export const retryProcessingLabel = 'Retry processing';

export type ProcessingStage = 'upload' | 'transcription' | 'insights';

export function initialProcessingStage(recording: RecordingMetadata, reupload = false): ProcessingStage {
  if (reupload || !recording.backendRecordingId) return 'upload';
  const hasTranscript = Boolean(recording.transcript?.trim() || recording.transcriptTurns?.length);
  if (hasTranscript && (recording.failedStage === 'insights' || recording.processingStatus === 'completed' ||
    recording.processingStatus === 'ready_for_insights')) return 'insights';
  return 'transcription';
}

export function recordingRecovery(recording: RecordingMetadata) {
  if (recording.processingStatus !== 'failed') return null;
  if (recording.demoCase) return {
    action: 'retry' as const, title: 'Demo summary not ready',
    message: recording.processingError ?? 'The demo summary could not be generated. You can retry.',
    canPlay: false, offerPlayback: false,
  };
  if (recording.failedStage === 'no_speech' ||
      (recording.failedStage === 'transcription' && recording.processingError === noSpeechDetail)) {
    return {
      action: 'record' as const,
      title: 'No speech detected',
      message: 'I couldn’t detect speech in this recording. Your audio is saved.',
      canPlay: true,
      offerPlayback: true,
    };
  }
  if (recording.failedStage === 'audio_unavailable' ||
      (recording.failedStage === 'upload_rejected' && /^The local recording is (missing|empty)/.test(recording.processingError ?? ''))) {
    return {
      action: 'record' as const,
      title: 'Saved audio unavailable',
      message: 'I couldn’t find the audio for this recording on this device.',
      canPlay: false,
      offerPlayback: false,
    };
  }
  if (recording.failedStage === 'upload_rejected') {
    return {
      action: 'record' as const,
      title: 'Recording could not be processed',
      message: recording.processingError
        ? `${recording.processingError} Your audio is saved.`
        : 'I couldn’t process this audio file. Your audio is saved.',
      canPlay: true,
      offerPlayback: false,
    };
  }
  const step = recording.failedStage === 'upload' ? 'upload'
    : recording.failedStage === 'transcription' ? 'transcribe'
      : recording.failedStage === 'insights' ? 'summarize' : 'process';
  return {
    action: 'retry' as const,
    title: step === 'upload' ? 'Upload failed' : step === 'transcribe' ? 'Transcription failed'
      : step === 'summarize' ? 'Summary failed' : 'Processing interrupted',
    message: `I couldn’t ${step} your recording. Your audio is saved.`,
    canPlay: true,
    offerPlayback: false,
  };
}
