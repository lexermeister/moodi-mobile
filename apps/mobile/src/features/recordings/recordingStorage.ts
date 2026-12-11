import type { DemoTranscriptCase } from './demoTranscripts';
import { Directory, File, FileMode, Paths } from 'expo-file-system';

import { SavedAudioUnavailableError } from './audioUploadError';
import { isSessionInsightsResponse } from './sessionInsightsTypes';
import { isRecordingMetadata, type RecordingMetadata } from './recordingMetadata';
export type { RecordingMetadata, RecordingFailedStage, RecordingProcessingStatus } from './recordingMetadata';

const recordingsDirectory = new Directory(Paths.document, 'recordings');
const indexFile = new File(recordingsDirectory, 'index.json');

function ensureRecordingsDirectory() {
  recordingsDirectory.create({ idempotent: true, intermediates: true });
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
  const temporaryIndex = new File(
    recordingsDirectory,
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

export function getRecordingUri(recording: Pick<RecordingMetadata, 'fileName'>) {
  return new File(recordingsDirectory, recording.fileName).uri;
}

export async function loadRecordings(): Promise<RecordingMetadata[]> {
  ensureRecordingsDirectory();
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
    .filter(item => isRecordingMetadata(item))
    .filter((recording) => {
      const file = new File(recordingsDirectory, recording.fileName);
      return isVerifiedM4A(file);
    })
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

export async function persistFinalizedRecording({
  sourceUri,
  createdAt,
  durationMs,
}: {
  sourceUri: string;
  createdAt: Date;
  durationMs: number;
}): Promise<RecordingMetadata> {
  ensureRecordingsDirectory();

  const source = new File(sourceUri);
  if (!isVerifiedM4A(source)) {
    throw new Error('The recording did not produce a valid M4A audio file.');
  }

  const id = createId(createdAt);
  const fileName = `${id}.m4a`;
  const destination = new File(recordingsDirectory, fileName);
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
    const existing = await loadRecordings();
    await writeIndex([recording, ...existing.filter((item) => item.id !== recording.id)]);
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
  const existing = await loadRecordings();
  if (!existing.some((item) => item.id === recording.id)) {
    throw new SavedAudioUnavailableError('The local recording no longer exists.');
  }

  await writeIndex(existing.map((item) => (item.id === recording.id ? recording : item)));
  return recording;
}

export async function deletePersistedRecording(recording: RecordingMetadata) {
  const file = new File(recordingsDirectory, recording.fileName);
  if (file.exists) {
    file.delete();
  }

  const existing = await loadRecordings();
  await writeIndex(existing.filter((item) => item.id !== recording.id));
}

export function clearPersistedRecordings() {
  if (recordingsDirectory.exists) {
    recordingsDirectory.delete();
  }
  ensureRecordingsDirectory();
}

export async function persistDemoRecording(_testCase: DemoTranscriptCase): Promise<RecordingMetadata> {
  throw new Error('Demo transcripts are available only on the local web app.');
}
