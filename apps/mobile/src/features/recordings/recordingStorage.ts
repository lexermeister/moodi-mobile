import { createDemoRecording, type DemoTranscriptCase } from './demoTranscripts';
import { Directory, File, FileMode, Paths } from 'expo-file-system';

import { SavedAudioUnavailableError } from './audioUploadError';
import { isSessionInsightsResponse } from './sessionInsightsTypes';
import { isRecordingMetadata, type RecordingMetadata } from './recordingMetadata';
import { isPrivateSession, privateCacheScope, workspaceStorageKey } from '../demo/workspaceSession.native';
import { privateHistory } from '../demo/privateHistory.native';
import { isWorkspaceId } from '../demo/nativeWorkspaceTransport';
export type { RecordingMetadata, RecordingFailedStage, RecordingProcessingStatus } from './recordingMetadata';

function recordingsDirectory() { return new Directory(Paths.document, workspaceStorageKey('recordings')); }
function privateAudioDirectory(owner: string) {
  if (!isWorkspaceId(owner)) throw new Error('Invalid private account.');
  return new Directory(Paths.cache, 'moodi-private-audio', owner);
}
export function clearPrivateAudioCache(owner: string) {
  const folder = privateAudioDirectory(owner);
  if (folder.exists) folder.delete();
}
const recordingExtensions = ['.m4a', '.demo-session'];
let pendingIndex = Promise.resolve();

function withRecordingIndex<T>(operation: () => Promise<T>): Promise<T> {
  const result = pendingIndex.then(operation);
  pendingIndex = result.then(() => undefined, () => undefined);
  return result;
}

function ensureRecordingsDirectory() {
  recordingsDirectory().create({ idempotent: true, intermediates: true });
}

function localDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function createId(createdAt: Date) {
  const timestamp = createdAt.toISOString().replace(/[:.]/g, '-');
  const suffix = Math.random().toString(36).slice(2, 10);
  return `${timestamp}-${suffix}`;
}

function isVerifiedM4A(file: File) {
  if (!file.exists || file.size <= 0 || file.extension.toLowerCase() !== '.m4a') {
    return false;
  }

  const handle = file.open(FileMode.ReadOnly);
  try {
    const header = handle.readBytesSync(12);
    return (
      header.length >= 8 &&
      header[4] === 0x66 &&
      header[5] === 0x74 &&
      header[6] === 0x79 &&
      header[7] === 0x70
    );
  } finally {
    handle.close();
  }
}

async function writeIndex(recordings: RecordingMetadata[]) {
  ensureRecordingsDirectory();
  const directory = recordingsDirectory();
  const indexFile = new File(directory, 'index.json');
  const temporaryIndex = new File(
    directory,
    `index-${Date.now()}-${Math.random().toString(36).slice(2)}.tmp`,
  );
  let moved = false;

  try {
    temporaryIndex.create({ overwrite: true });
    await temporaryIndex.write(JSON.stringify(recordings, null, 2));
    await temporaryIndex.move(indexFile, { overwrite: true });
    moved = true;
  } finally {
    // File.move updates this object's URI to the destination, so only clean up
    // before a successful move or we would delete the completed index.
    if (!moved && temporaryIndex.exists) {
      temporaryIndex.delete();
    }
  }
}

export function getRecordingUri(recording: Pick<RecordingMetadata, 'fileName' | 'backendRecordingId'>) {
  if (!isPrivateSession()) return new File(recordingsDirectory(), recording.fileName).uri;
  return loadPrivateAudio(recording);
}

async function loadPrivateAudio(recording: Pick<RecordingMetadata, 'fileName' | 'backendRecordingId'>) {
  const owner = privateCacheScope();
  const id = recording.backendRecordingId;
  const extension = recording.fileName.match(/\.(?:wav|m4a|aac)$/i)?.[0];
  if (!id || !isWorkspaceId(id) || !extension) throw new SavedAudioUnavailableError('The private recording is unavailable.');
  const directory = privateAudioDirectory(owner);
  const file = new File(directory, id + extension.toLowerCase());
  if (!file.exists) {
    const response = await privateHistory('/recordings/' + encodeURIComponent(id) + '/audio');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || privateCacheScope() !== owner) throw new SavedAudioUnavailableError('The private recording is unavailable.');
    directory.create({ idempotent: true, intermediates: true });
    file.create({ overwrite: true });
    await file.write(bytes);
    try {
      if (privateCacheScope() !== owner) throw new Error('Your session ended.');
    } catch (failure) {
      if (file.exists) file.delete();
      throw failure;
    }
  }
  return file.uri;
}

async function readIndex(): Promise<RecordingMetadata[]> {
  ensureRecordingsDirectory();
  const directory = recordingsDirectory();
  const indexFile = new File(directory, 'index.json');
  if (!indexFile.exists) {
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(await indexFile.text());
  } catch {
    await writeIndex([]);
    return [];
  }

  if (!Array.isArray(parsed)) {
    await writeIndex([]);
    return [];
  }

  let needsRewrite = false;
  const valid = parsed
    .filter(item => isRecordingMetadata(item, recordingExtensions))
    .filter(recording => recording.demoCase || isVerifiedM4A(new File(directory, recording.fileName)))
    .map((recording) => {
      if (
        recording.sessionInsights !== undefined &&
        !isSessionInsightsResponse(recording.sessionInsights)
      ) {
        needsRewrite = true;
        const {
          sessionInsights: _staleInsights,
          sessionInsightsReview: _staleReview,
          ...current
        } = recording;
        return {
          ...current,
          processingStatus: current.transcript ? ('ready_for_insights' as const) : ('local' as const),
        };
      }
      const currentRecording: RecordingMetadata = {
        ...recording,
        sessionInsights: recording.sessionInsights,
      };
      if (
        currentRecording.processingStatus === 'completed' &&
        !currentRecording.sessionInsights &&
        currentRecording.transcript
      ) {
        needsRewrite = true;
        return { ...currentRecording, processingStatus: 'ready_for_insights' as const };
      }
      return currentRecording;
    })
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  if (valid.length !== parsed.length || needsRewrite) {
    await writeIndex(valid);
  }

  return valid;
}

export async function loadRecordings(): Promise<RecordingMetadata[]> {
  if (isPrivateSession()) {
    const owner = privateCacheScope();
    const items: unknown = await (await privateHistory('/library')).json();
    if (privateCacheScope() !== owner || !Array.isArray(items) || !items.every(item =>
      isRecordingMetadata(item, ['.wav', '.m4a', '.aac']) && item.backendRecordingId === item.id &&
      isWorkspaceId(item.id) && (!item.sessionInsights || isSessionInsightsResponse(item.sessionInsights)))) {
      throw new Error('Could not read the private session library.');
    }
    return items;
  }
  return withRecordingIndex(readIndex);
}

async function addRecording(recording: RecordingMetadata) {
  await withRecordingIndex(async () => {
    const existing = await readIndex();
    await writeIndex([recording, ...existing.filter(item => item.id !== recording.id)]);
  });
  return recording;
}

export async function persistFinalizedRecording({
  sourceUri,
  createdAt,
  durationMs,
}: {
  sourceUri: string;
  createdAt: Date;
  durationMs: number;
}): Promise<RecordingMetadata> {
  const source = new File(sourceUri);
  if (!isVerifiedM4A(source)) {
    throw new Error('The recording did not produce a valid M4A audio file.');
  }

  if (isPrivateSession()) {
    const owner = privateCacheScope();
    const { uploadRecording } = await import('./recordingApi');
    const duration = Math.max(0, Math.round(durationMs));
    const sessionDate = localDate(createdAt);
    const saved = await uploadRecording(sourceUri, { sessionDate, durationMs: duration });
    if (privateCacheScope() !== owner) throw new Error('Your session ended.');
    if (source.exists) source.delete();
    return { id: saved.id, backendRecordingId: saved.id, fileName: saved.filename, sizeBytes: saved.size_bytes,
      createdAt: createdAt.toISOString(), durationMs: duration, sessionDate, processingStatus: 'local' };
  }

  ensureRecordingsDirectory();

  const id = createId(createdAt);
  const fileName = `${id}.m4a`;
  const destination = new File(recordingsDirectory(), fileName);
  await source.copy(destination);

  if (!isVerifiedM4A(destination)) {
    if (destination.exists) {
      destination.delete();
    }
    throw new Error('The recording could not be verified after finalization.');
  }

  const recording: RecordingMetadata = {
    id,
    fileName,
    createdAt: createdAt.toISOString(),
    sessionDate: localDate(createdAt),
    durationMs: Math.max(0, Math.round(durationMs)),
    sizeBytes: destination.size,
    processingStatus: 'local',
  };

  try {
    await addRecording(recording);
  } catch (error) {
    destination.delete();
    throw error;
  }

  if (source.uri !== destination.uri && source.exists) {
    source.delete();
  }

  if (__DEV__) {
    console.log(`[Moodi] Saved recording: ${destination.uri}`);
  }

  return recording;
}

export async function updatePersistedRecording(
  recording: RecordingMetadata,
): Promise<RecordingMetadata> {
  if (isPrivateSession()) return recording;
  return withRecordingIndex(async () => {
    const existing = await readIndex();
    if (!existing.some((item) => item.id === recording.id)) {
      throw new SavedAudioUnavailableError('The local recording no longer exists.');
    }

    await writeIndex(existing.map((item) => (item.id === recording.id ? recording : item)));
    return recording;
  });
}

export async function deletePersistedRecording(recording: RecordingMetadata) {
  if (isPrivateSession()) {
    await privateHistory('/library/' + encodeURIComponent(recording.id), { method: 'DELETE' });
    const owner = privateCacheScope();
    const extension = recording.fileName.match(/\.(?:wav|m4a|aac)$/i)?.[0];
    if (extension && isWorkspaceId(recording.id)) {
      const file = new File(privateAudioDirectory(owner), recording.id + extension.toLowerCase());
      if (file.exists) file.delete();
    }
    return;
  }
  return withRecordingIndex(async () => {
    if (!recording.demoCase) {
      const file = new File(recordingsDirectory(), recording.fileName);
      if (file.exists) file.delete();
    }
    const existing = await readIndex();
    await writeIndex(existing.filter((item) => item.id !== recording.id));
  });
}

export function clearPersistedRecordings() {
  if (isPrivateSession()) throw new Error('Private history cannot be reset from the demo.');
  return withRecordingIndex(async () => {
    const directory = recordingsDirectory();
    if (directory.exists) directory.delete();
    ensureRecordingsDirectory();
  });
}

export function persistDemoRecording(testCase: DemoTranscriptCase) {
  if (isPrivateSession()) throw new Error('Sample transcripts are available in the demo.');
  const createdAt = new Date();
  return addRecording(createDemoRecording(testCase, createId(createdAt), createdAt));
}
