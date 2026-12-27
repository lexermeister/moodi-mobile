import { isPrivateSession } from '../demo/workspaceSession.ts';
import { privateHistory } from '../demo/privateHistory.ts';
import { createDemoRecording, type DemoTranscriptCase } from './demoTranscripts';
import { isSessionInsightsResponse } from './sessionInsightsTypes';
import { isRecordingMetadata, type RecordingMetadata } from './recordingMetadata';
import {
  readBrowserRecordings, saveBrowserRecording, updateBrowserRecording,
  removeBrowserRecording, clearBrowserRecordings,
} from './browserRecordingDatabase';
import { browserAudioExtension } from './browserRecordingFormat';
import { SavedAudioUnavailableError } from './audioUploadError';
import { appNow } from '../demo/appClock';

export type { RecordingMetadata, RecordingFailedStage, RecordingProcessingStatus } from './recordingMetadata';

const recordingUrls = new Map<string, string>();

function rememberAudio(fileName: string, audio: Blob) {
  if (!recordingUrls.has(fileName)) recordingUrls.set(fileName, URL.createObjectURL(audio));
}

function releaseAudio(fileName: string) {
  const uri = recordingUrls.get(fileName);
  if (uri) URL.revokeObjectURL(uri);
  recordingUrls.delete(fileName);
}

async function loadPrivateAudio(id: string, fileName: string) {
  const response = await privateHistory('/recordings/' + encodeURIComponent(id) + '/audio');
  rememberAudio(fileName, await response.blob());
  return recordingUrls.get(fileName)!;
}

export function getRecordingUri(recording: Pick<RecordingMetadata, 'fileName' | 'backendRecordingId'>) {
  const uri = recordingUrls.get(recording.fileName);
  if (!uri && isPrivateSession() && recording.backendRecordingId) {
    return loadPrivateAudio(recording.backendRecordingId, recording.fileName);
  }
  if (!uri) throw new SavedAudioUnavailableError('The local recording is missing.');
  return uri;
}

export async function loadRecordings(): Promise<RecordingMetadata[]> {
  if (isPrivateSession()) {
    const items: unknown = await (await privateHistory('/library')).json();
    if (!Array.isArray(items) || !items.every(item =>
      isRecordingMetadata(item, ['.wav', '.m4a', '.aac']) && item.backendRecordingId === item.id &&
      (!item.sessionInsights || isSessionInsightsResponse(item.sessionInsights)))) {
      throw new Error('Could not read the private session library.');
    }
    return items;
  }
  const saved = await readBrowserRecordings();
  const recordings: RecordingMetadata[] = [];
  for (const item of saved) {
    if (!isRecordingMetadata(item.metadata, ['.wav', '.m4a', '.webm', '.ogg', '.demo-session'])) continue;
    if (item.metadata.demoCase ? item.audio !== null : !(item.audio instanceof Blob) || !item.audio.size) continue;
    let recording: RecordingMetadata = item.metadata as RecordingMetadata;
    if (recording.sessionInsights !== undefined && !isSessionInsightsResponse(recording.sessionInsights)) {
      const { sessionInsights: _staleInsights, sessionInsightsReview: _staleReview, ...current } = recording;
      recording = { ...current, processingStatus: current.transcript ? 'ready_for_insights' : 'local' };
      await updateBrowserRecording(recording);
    } else if (recording.processingStatus === 'completed' && !recording.sessionInsights && recording.transcript) {
      recording = { ...recording, processingStatus: 'ready_for_insights' };
      await updateBrowserRecording(recording);
    }
    if (item.audio) rememberAudio(recording.fileName, item.audio);
    recordings.push(recording);
  }
  return recordings.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
}

export async function persistFinalizedRecording({ sourceUri, createdAt, durationMs }: {
  sourceUri: string; createdAt: Date; durationMs: number;
}): Promise<RecordingMetadata> {
  const sessionDate = `${createdAt.getFullYear()}-${`${createdAt.getMonth() + 1}`.padStart(2, '0')}-${`${createdAt.getDate()}`.padStart(2, '0')}`;
  if (isPrivateSession()) {
    const { uploadRecording } = await import('./recordingApi');
    const duration = Math.max(0, Math.round(durationMs));
    const saved = await uploadRecording(sourceUri, { sessionDate, durationMs: duration });
    if (sourceUri.startsWith('blob:')) URL.revokeObjectURL(sourceUri);
    return { id: saved.id, backendRecordingId: saved.id, fileName: saved.filename, sizeBytes: saved.size_bytes,
      createdAt: createdAt.toISOString(), durationMs: duration, sessionDate, processingStatus: 'local' };
  }
  const response = await fetch(sourceUri);
  if (!response.ok) throw new Error('The recording audio could not be read.');
  const audio = await response.blob();
  if (!audio.size) throw new Error('The recording is empty.');
  const extension = browserAudioExtension(audio.type);
  const id = crypto.randomUUID();
  const recording: RecordingMetadata = {
    id, fileName: `${id}${extension}`, createdAt: createdAt.toISOString(),
    sessionDate,
    durationMs: Math.max(0, Math.round(durationMs)), sizeBytes: audio.size, processingStatus: 'local',
  };
  await saveBrowserRecording(recording, audio);
  rememberAudio(recording.fileName, audio);
  if (sourceUri.startsWith('blob:')) URL.revokeObjectURL(sourceUri);
  return recording;
}

export async function persistDemoRecording(testCase: DemoTranscriptCase): Promise<RecordingMetadata> {
  if (isPrivateSession()) throw new Error('Sample transcripts are available in the demo.');
  const recording = createDemoRecording(testCase, crypto.randomUUID(), appNow());
  await saveBrowserRecording(recording, null);
  return recording;
}

export async function updatePersistedRecording(recording: RecordingMetadata): Promise<RecordingMetadata> {
  // In private mode the server rebuilds the library from authoritative artifacts.
  if (!isPrivateSession()) await updateBrowserRecording(recording);
  return recording;
}

export async function deletePersistedRecording(recording: RecordingMetadata) {
  if (isPrivateSession()) {
    await privateHistory('/library/' + encodeURIComponent(recording.id), { method: 'DELETE' });
  } else {
    await removeBrowserRecording(recording.id);
  }
  releaseAudio(recording.fileName);
}

export async function clearPersistedRecordings() {
  if (isPrivateSession()) throw new Error('Private history cannot be reset from the demo.');
  await clearBrowserRecordings();
  for (const fileName of recordingUrls.keys()) releaseAudio(fileName);
}
