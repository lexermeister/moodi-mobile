import assert from 'node:assert/strict';
import test from 'node:test';
import { canUseDemoTranscripts, demoTranscriptCases } from '../src/features/recordings/demoTranscripts.ts';
import { recordingRecovery } from '../src/features/recordings/recordingRecovery.ts';

test('shows exactly three fictional cases on explicitly enabled local and hosted web builds', () => {
  assert.deepEqual(demoTranscriptCases.map(x => x.id), ['low-mood', 'social-anxiety', 'perfectionism']);
  assert.equal(canUseDemoTranscripts('web', '1', 'http://127.0.0.1:8790', '127.0.0.1'), true);
  assert.equal(canUseDemoTranscripts('web', undefined, 'http://127.0.0.1:8790', '127.0.0.1'), false);
  assert.equal(canUseDemoTranscripts('ios', '1', 'http://127.0.0.1:8790', '127.0.0.1'), false);
  assert.equal(canUseDemoTranscripts('web', '1', 'https://example.com', '127.0.0.1'), false);
  assert.equal(canUseDemoTranscripts('web', '1', 'http://127.0.0.1:8790', 'example.com'), false);
  assert.equal(canUseDemoTranscripts('web', '1', 'https://api.example.com', 'example.com'), true);
  assert.equal(canUseDemoTranscripts('web', '1', 'http://api.example.com', 'example.com'), false);
  assert.equal(canUseDemoTranscripts('web', undefined, 'https://api.example.com', 'example.com'), false);
});

test('a failed demo makes no claim that audio was recorded and can retry', () => {
  const failure = recordingRecovery({ demoCase: 'low-mood', processingStatus: 'failed', failedStage: 'insights' });
  assert.equal(failure.action, 'retry');
  assert.equal(failure.canPlay, false);
  assert.match(failure.title, /Demo/);
});
