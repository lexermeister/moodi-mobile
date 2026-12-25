import assert from 'node:assert/strict';
import test from 'node:test';
import { waveEndpoint } from '../src/features/shell/waveTransport.ts';

test('native standalone Wave sends to the configured backend', () => {
  assert.equal(waveEndpoint(undefined, 'http://192.168.100.2:8080/'), 'http://192.168.100.2:8080/wave');
  assert.equal(waveEndpoint(undefined, '   '), undefined);
});

test('guest and private Wave preserve their active workspace API prefix', () => {
  assert.equal(waveEndpoint('https://moodi.example/api', undefined), 'https://moodi.example/api/wave');
  assert.equal(waveEndpoint('https://moodi.example/private-api', 'http://local:8080'), 'https://moodi.example/private-api/wave');
  assert.equal(waveEndpoint('/private-api', ''), '/private-api/wave');
});
