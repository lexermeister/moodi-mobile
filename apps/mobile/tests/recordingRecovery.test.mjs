import assert from 'node:assert/strict';
import test from 'node:test';
import { noSpeechDetail, recordingRecovery } from '../src/features/recordings/recordingRecovery.ts';

test('offers re-recording for new and previously saved no-speech results', () => {
  const failed = { processingStatus: 'failed' };
  const recovery = recordingRecovery({ ...failed, failedStage: 'no_speech' });
  assert.equal(recovery.title, 'No speech detected');
  assert.equal(recovery.action, 'record');
  assert.deepEqual(
    recordingRecovery({ ...failed, failedStage: 'transcription', processingError: noSpeechDetail }),
    recovery,
  );
  assert.equal(
    recordingRecovery({ ...failed, failedStage: 'transcription', processingError: 'A transcript segment did not include a speaker label' }),
    null,
  );
});

test('retries a temporary upload failure and offers re-recording for rejected audio', () => {
  const failed = { processingStatus: 'failed' };
  assert.equal(recordingRecovery({ ...failed, failedStage: 'upload' }).action, 'upload');
  assert.equal(recordingRecovery({ ...failed, failedStage: 'upload_rejected' }).action, 'record');
  assert.equal(recordingRecovery({ processingStatus: 'uploading', failedStage: 'upload' }), null);
});
