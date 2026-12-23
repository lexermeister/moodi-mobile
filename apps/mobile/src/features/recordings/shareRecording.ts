import * as Sharing from 'expo-sharing';
import { getRecordingUri, type RecordingMetadata } from './recordingStorage';

export async function exportRecording(recording: RecordingMetadata) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }
  await Sharing.shareAsync(await getRecordingUri(recording), {
    dialogTitle: 'Export Moodi recording',
    mimeType: recording.fileName.endsWith('.wav') ? 'audio/wav' : recording.fileName.endsWith('.aac') ? 'audio/aac' : 'audio/mp4',
    UTI: recording.fileName.endsWith('.wav') ? 'com.microsoft.waveform-audio' : recording.fileName.endsWith('.aac') ? 'public.aac-audio' : 'public.mpeg-4-audio',
  });
}
