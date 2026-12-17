import { SavedAudioUnavailableError } from './audioUploadError';
import { File, UploadType } from 'expo-file-system';

export async function uploadAudioFile(uri: string, url: string, signal: AbortSignal,
  _details?: { sessionDate: string; durationMs: number }) {
  const file = new File(uri);
  if (!file.exists || file.size <= 0) {
    throw new SavedAudioUnavailableError('The local recording is missing or empty.');
  }
  return file.upload(url, {
    fieldName: 'file',
    httpMethod: 'POST',
    mimeType: 'audio/mp4',
    sessionType: 'foreground',
    signal,
    uploadType: UploadType.MULTIPART,
  });
}
