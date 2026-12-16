import assert from 'node:assert/strict';
import test from 'node:test';
import { canUseDemoTranscripts, createDemoRecording, demoTranscriptCases } from '../src/features/recordings/demoTranscripts.ts';
import { recordingRecovery } from '../src/features/recordings/recordingRecovery.ts';

test('shows exactly three fictional cases on explicitly enabled local and hosted web builds', () => {
  assert.deepEqual(demoTranscriptCases.map(x => x.id), ['low-mood', 'social-anxiety', 'perfectionism']);
  assert.equal(canUseDemoTranscripts('web', '1', 'http://127.0.0.1:8790', '127.0.0.1'), true);
  assert.equal(canUseDemoTranscripts('web', undefined, 'http://127.0.0.1:8790', '127.0.0.1'), false);
  assert.equal(canUseDemoTranscripts('web', '1', 'https://example.com', '127.0.0.1'), false);
  assert.equal(canUseDemoTranscripts('web', '1', 'http://127.0.0.1:8790', 'example.com'), false);
  assert.equal(canUseDemoTranscripts('web', '1', 'https://api.example.com', 'example.com'), true);
  assert.equal(canUseDemoTranscripts('web', '1', 'http://api.example.com', 'example.com'), false);
  assert.equal(canUseDemoTranscripts('web', undefined, 'https://api.example.com', 'example.com'), false);
});

test('enables the fictional transcript picker only in opted-in native builds with a reachable API configuration', () => {
  for (const platform of ['ios', 'android']) {
    for (const api of ['http://localhost:8000', 'http://[::1]:8000', 'http://10.0.2.2:8000',
      'http://172.19.1.4:8080', 'http://192.168.1.42:8080', 'http://moodi.local:8000', 'https://api.example.com']) {
      assert.equal(canUseDemoTranscripts(platform, '1', api, undefined), true, api);
    }
    assert.equal(canUseDemoTranscripts(platform, '1', 'http://api.example.com', undefined), false);
    assert.equal(canUseDemoTranscripts(platform, '1', undefined, undefined), false);
    assert.equal(canUseDemoTranscripts(platform, undefined, 'https://api.example.com', undefined), false);
  }
});

test('a fictional session starts with metadata and no audio file on either platform', () => {
  const createdAt = new Date('2026-12-11T11:00:00Z');
  assert.deepEqual(createDemoRecording('low-mood', 'demo-id', createdAt), {
    id: 'demo-id', demoCase: 'low-mood', fileName: 'demo-id.demo-session',
    createdAt: createdAt.toISOString(), durationMs: 0, sizeBytes: 0, processingStatus: 'local',
  });
});

test('a failed demo makes no claim that audio was recorded and can retry', () => {
  const failure = recordingRecovery({ demoCase: 'low-mood', processingStatus: 'failed', failedStage: 'insights' });
  assert.equal(failure.action, 'retry');
  assert.equal(failure.canPlay, false);
  assert.match(failure.title, /Demo/);
});
