import assert from 'node:assert/strict';
import test from 'node:test';
import { RecordingSession } from '../src/features/recordings/recordingSession.ts';

const noop = async () => {};
const deferred = () => Promise.withResolvers();

function capture() {
  const phases = [];
  const session = new RecordingSession(phase => phases.push(phase));
  let now = 0;
  let elapsed = 0;
  let startedAt = null;
  const samples = [];
  const calls = [];
  const recorder = {
    uri: null,
    getStatus: () => ({ durationMillis: elapsed + (startedAt === null ? 0 : now - startedAt) }),
    record() { calls.push('record'); startedAt = now; },
    pause() {
      calls.push('pause');
      elapsed = this.getStatus().durationMillis;
      startedAt = null;
    },
    async stop() {
      calls.push('stop');
      elapsed = 0; // Native stop resets duration; metadata must use the earlier snapshot.
      startedAt = null;
      this.uri = 'file:///synthetic-session.m4a';
    },
  };
  session.setPhase('starting');
  recorder.record();
  session.setPhase('recording');
  return { session, recorder, phases, calls, samples,
    advance(ms, sample) {
      now += ms;
      if (startedAt !== null && sample) samples.push(sample);
      session.observeDuration(recorder.getStatus().durationMillis);
    },
  };
}

test('repeated pauses preserve one capture, exclude paused time, and finalize only on Stop', async () => {
  const { session, recorder, advance, samples, calls } = capture();
  advance(1000, 'first');
  await session.pause(recorder, noop);
  advance(9000, 'private paused speech');
  assert.equal(session.durationMs, 1000);
  assert.equal(recorder.uri, null);
  await session.resume(recorder, noop, () => true, noop);
  advance(2000, 'second');
  await session.pause(recorder, noop);
  advance(5000, 'more private speech');
  await session.resume(recorder, noop, () => true, noop);
  advance(500, 'third');
  const saved = await session.finish(recorder, async audio => audio, noop);
  assert.deepEqual(saved, { sourceUri: 'file:///synthetic-session.m4a', durationMs: 3500 });
  assert.deepEqual(samples, ['first', 'second', 'third']);
  assert.equal(calls.filter(call => call === 'stop').length, 1);
  assert.equal(session.phase, 'idle');
});

test('Stop while paused flushes the recorder before saving and blocks duplicate processing', async () => {
  const { session, recorder, advance } = capture();
  advance(1234);
  await session.pause(recorder, noop);
  const write = deferred();
  const order = [];
  const finalize = async audio => {
    assert.equal(recorder.uri, audio.sourceUri);
    order.push('saving');
    await write.promise;
    order.push('processing');
    return audio;
  };
  const first = session.finish(recorder, finalize, async () => { order.push('cleanup'); });
  assert.equal(await session.finish(recorder, finalize, noop), null);
  await session.resume(recorder, noop, () => true, noop);
  assert.equal(session.phase, 'stopping');
  write.resolve();
  assert.equal((await first).durationMs, 1234);
  assert.deepEqual(order, ['saving', 'processing', 'cleanup']);
});

test('backgrounding keeps manual pause and never resumes automatically', async () => {
  const { session, recorder, calls } = capture();
  assert.equal(session.background(), true); // The hook must finalize active recording.
  await session.pause(recorder, noop);
  assert.equal(session.background(), false);
  await session.resume(recorder, noop, () => false, noop);
  assert.equal(session.phase, 'paused');
  assert.deepEqual(calls, ['record', 'pause']);
  await session.resume(recorder, noop, () => true, noop);
  assert.equal(session.phase, 'recording');
});

test('leaving and reentering foreground during Resume cancels it', async () => {
  const { session, recorder, calls } = capture();
  await session.pause(recorder, noop);
  const preparation = deferred();
  const resume = session.resume(recorder, () => preparation.promise, () => true, noop);
  assert.equal(session.phase, 'resuming');
  session.background();
  preparation.resolve();
  await assert.rejects(resume, /still paused/);
  assert.equal(session.phase, 'paused');
  assert.deepEqual(calls, ['record', 'pause']);
});

test('a failed Resume preserves captured audio and allows Stop', async () => {
  const { session, recorder, advance } = capture();
  advance(1200);
  await session.pause(recorder, noop);
  await assert.rejects(session.resume(recorder, async () => { throw new Error('permission revoked'); },
    () => true, noop), /permission revoked/);
  assert.equal(session.phase, 'paused');
  const saved = await session.finish(recorder, async audio => audio, noop);
  assert.equal(saved.durationMs, 1200);
});

test('rapid Pause and Resume taps cannot overlap transitions or stop prematurely', async () => {
  const { session, recorder, calls } = capture();
  const release = deferred();
  const pause = session.pause(recorder, () => release.promise);
  await session.pause(recorder, noop);
  await session.resume(recorder, noop, () => true, noop);
  assert.equal(await session.finish(recorder, async () => assert.fail(), noop), null);
  assert.equal(session.phase, 'pausing');
  assert.equal(session.background(), false);
  release.resolve();
  await pause;
  const preparation = deferred();
  const resume = session.resume(recorder, () => preparation.promise, () => true, noop);
  await session.resume(recorder, noop, () => true, noop);
  preparation.resolve();
  await resume;
  assert.deepEqual(calls, ['record', 'pause', 'record']);
});

test('a recorder Pause failure keeps recording available for Stop', async () => {
  const { session, recorder } = capture();
  recorder.pause = () => { throw new Error('pause failed'); };
  await assert.rejects(session.pause(recorder, noop), /pause failed/);
  assert.equal(session.phase, 'recording');
  assert.ok(await session.finish(recorder, async audio => audio, noop));
});

test('an already finished recorder event saves its audio without stopping it twice', async () => {
  const { session, recorder, advance, calls } = capture();
  advance(3210);
  await session.pause(recorder, noop);
  const saved = await session.finish(recorder, async audio => audio, noop,
    { isFinished: true, url: 'blob:interrupted' });
  assert.deepEqual(saved, { sourceUri: 'blob:interrupted', durationMs: 3210 });
  assert.equal(calls.includes('stop'), false);
});

test('failed saving cleans up and never reports a completed recording', async () => {
  const { session, recorder } = capture();
  let cleaned = false;
  await assert.rejects(session.finish(recorder, async () => { throw new Error('disk full'); },
    async () => { cleaned = true; }), /disk full/);
  assert.equal(cleaned, true);
  assert.equal(session.phase, 'idle');
});

test('a failed save finalizes once and releases the capture for a fresh recording', async () => {
  const { session, recorder, advance, calls } = capture();
  advance(1234);
  const save = deferred();
  const order = [];
  const finish = session.finish(recorder, () => {
    order.push('save');
    return save.promise;
  }, async () => { order.push('cleanup'); });
  const reportedFailure = assert.rejects(finish, /local storage unavailable/);
  assert.equal(await session.finish(recorder, () => assert.fail('duplicate save'), noop), null);
  save.reject(new Error('local storage unavailable'));
  await reportedFailure;
  assert.deepEqual(order, ['save', 'cleanup']);
  assert.equal(calls.filter(call => call === 'stop').length, 1);
  assert.equal(session.phase, 'idle');
});

test('new captures reset duration and ignore stale polling values while paused', async () => {
  const { session, recorder, advance } = capture();
  advance(1000);
  await session.pause(recorder, noop);
  session.observeDuration(9000);
  assert.equal(session.durationMs, 1000);
  await session.finish(recorder, async audio => audio, noop);
  session.setPhase('starting');
  assert.equal(session.durationMs, 0);
});

test('recorder status failures during Stop still release the audio session', async () => {
  const { session, recorder } = capture();
  let cleaned = false;
  recorder.getStatus = () => { throw new Error('media services reset'); };
  await assert.rejects(session.finish(recorder, async () => assert.fail('Must not save invalid audio'),
    async () => { cleaned = true; }), /media services reset/);
  assert.equal(cleaned, true);
  assert.equal(session.phase, 'idle');
});

test('a native Resume error leaves the session paused and retryable', async () => {
  const { session, recorder } = capture();
  await session.pause(recorder, noop);
  const record = recorder.record;
  recorder.record = () => { throw new Error('audio input unavailable'); };
  await assert.rejects(session.resume(recorder, noop, () => true, noop), /audio input unavailable/);
  assert.equal(session.phase, 'paused');
  recorder.record = record;
  await session.resume(recorder, noop, () => true, noop);
  assert.equal(session.phase, 'recording');
});
