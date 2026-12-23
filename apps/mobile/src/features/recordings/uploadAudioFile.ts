import { AudioUploadError, SavedAudioUnavailableError } from './audioUploadError';
import { File, UploadType } from 'expo-file-system';
import { moodiFetch, workspacesEnabled } from '../demo/workspaceSession.native';

export async function uploadAudioFile(uri: string, url: string, signal: AbortSignal,
  details?: { sessionDate: string; durationMs: number }) {
  const file = new File(uri);
  if (!file.exists || file.size <= 0) {
    throw new SavedAudioUnavailableError('The local recording is missing or empty.');
  }
  if (workspacesEnabled()) {
    if (file.size > 25 * 1024 * 1024) throw new AudioUploadError('This recording exceeds the 25 MB transcription limit.');
    const form = new FormData();
    if (details) {
      form.append('session_date', details.sessionDate);
      form.append('duration_ms', String(details.durationMs));
    }
    form.append('file', file);
    const response = await moodiFetch(url, { method: 'POST', body: form, signal });
    return { status: response.status, body: await response.text() };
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
