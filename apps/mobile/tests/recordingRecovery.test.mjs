import assert from 'node:assert/strict';
import test from 'node:test';
import { initialProcessingStage, noSpeechDetail, recordingRecovery } from '../src/features/recordings/recordingRecovery.ts';

test('offers re-recording for new and previously saved no-speech results', () => {
  const failed = { processingStatus: 'failed' };
  const recovery = recordingRecovery({ ...failed, failedStage: 'no_speech' });
  assert.equal(recovery.title, 'No speech detected');
  assert.equal(recovery.action, 'record');
  assert.equal(recovery.offerPlayback, true);
  assert.equal(recovery.message, 'I couldn’t detect speech in this recording. Your audio is saved.');
  assert.deepEqual(
    recordingRecovery({ ...failed, failedStage: 'transcription', processingError: noSpeechDetail }),
    recovery,
  );
  assert.equal(recordingRecovery({
    ...failed, failedStage: 'transcription', processingError: 'A transcript segment did not include a speaker label',
  }).title, 'Transcription failed');
});

test('distinguishes retryable steps from rejected or missing audio', () => {
  const failed = { processingStatus: 'failed' };
  for (const [stage, title] of [['upload', 'Upload failed'], ['transcription', 'Transcription failed'], ['insights', 'Summary failed']]) {
    assert.equal(recordingRecovery({ ...failed, failedStage: stage }).action, 'retry');
    assert.equal(recordingRecovery({ ...failed, failedStage: stage }).title, title);
  }
  assert.equal(recordingRecovery({ ...failed, failedStage: 'upload_rejected' }).action, 'record');
  const missing = recordingRecovery({ ...failed, failedStage: 'audio_unavailable' });
  assert.equal(missing.action, 'record');
  assert.equal(missing.canPlay, false);
  assert.deepEqual(recordingRecovery({
    ...failed, failedStage: 'upload_rejected', processingError: 'The local recording is missing.',
  }), missing);
  assert.equal(recordingRecovery({ processingStatus: 'uploading', failedStage: 'upload' }), null);
});

test('retries only the remaining steps for the saved upload and transcript', () => {
  const uploaded = { backendRecordingId: 'server-id', processingStatus: 'failed' };
  const transcript = { transcript: 'Saved transcript' };
  assert.equal(initialProcessingStage({ ...uploaded, backendRecordingId: undefined, ...transcript }), 'upload');
  assert.equal(initialProcessingStage({ ...uploaded, failedStage: 'transcription', ...transcript }), 'transcription');
  assert.equal(initialProcessingStage({ ...uploaded, failedStage: 'insights' }), 'transcription');
  assert.equal(initialProcessingStage({ ...uploaded, failedStage: 'insights', ...transcript }), 'insights');
  assert.equal(initialProcessingStage({ ...uploaded, failedStage: 'insights', ...transcript }, true), 'upload');
});
