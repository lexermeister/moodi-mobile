import { downloadFile } from '@/lib/downloadFile';
import { getRecordingUri, type RecordingMetadata } from './recordingStorage';

export async function exportRecording(recording: RecordingMetadata) {
  downloadFile(await getRecordingUri(recording), recording.fileName);
}
