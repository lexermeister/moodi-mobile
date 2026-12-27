import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { breathAt, breathLabel, breathSound, CLOSING_MS, phaseAt, ROUND_MS, SETTLE_MS, SIDE_MS } from '../src/features/actions/boxBreathing.ts';
import { breathSamples, SAMPLE_RATE } from '../src/features/actions/breathSamples.ts';
import { createBreathVoice } from '../src/features/actions/breathVoice.ts';
import { encodeWav, WEB_SAMPLE_RATE } from '../src/features/recordings/wavEncoding.ts';

const total = 2 * ROUND_MS;
/** Runs the guide's own clock and writes down what is heard, and when. */
function listen({ gentle = false, on = true, step = 16, from = -SETTLE_MS, until = total + CLOSING_MS, during } = {}) {
  const heard = [];
  let ms = from;
  const voice = createBreathVoice({ play: sound => heard.push([ms, sound]), stop: () => { if (heard.at(-1)?.[1] !== 'stop') heard.push([ms, 'stop']); } },
    { total, gentle, on });
  for (; ms <= until; ms += step) {
    during?.(ms, voice);
    voice.enter(phaseAt(ms, total));
  }
  return heard;
}
const sounds = heard => heard.filter(([, sound]) => sound !== 'stop');

test('a phase changes exactly when its side of the box begins', () => {
  assert.equal(phaseAt(-SETTLE_MS, total), -1);
  assert.equal(phaseAt(-1, total), -1);
  for (let phase = 0; phase < 8; phase++) {
    assert.equal(phaseAt(phase * SIDE_MS, total), phase);
    assert.equal(phaseAt((phase + 1) * SIDE_MS - 1, total), phase);
    assert.equal(breathAt(phase * SIDE_MS).side, phase % 4, 'The animation is on the same side');
  }
  assert.equal(phaseAt(total, total), 8);
  assert.equal(phaseAt(total + CLOSING_MS, total), 8, 'The goodbye is one quiet phase');
});

test('box breathing is heard as in, hold, out, hold, one sound as each side begins', () => {
  assert.deepEqual(sounds(listen({ step: 1 })), [[0, 'in'], [4000, 'hold'], [8000, 'out'], [12000, 'hold'],
    [16000, 'in'], [20000, 'hold'], [24000, 'out'], [28000, 'hold']]);
  // On a real screen the clock moves a frame at a time, and slow frames move it by at most 100 ms.
  for (const step of [8, 16, 33, 100]) {
    const heard = sounds(listen({ step }));
    assert.equal(heard.length, 8);
    heard.forEach(([ms], index) => assert.ok(ms >= index * SIDE_MS && ms < index * SIDE_MS + step, `${ms} with ${step} ms frames`));
  }
});

test('a plan without breath-holding rests in silence', () => {
  assert.deepEqual(sounds(listen({ gentle: true, step: 1 })), [[0, 'in'], [8000, 'out'], [16000, 'in'], [24000, 'out']]);
  for (let phase = 0; phase < 8; phase++) {
    assert.equal(breathSound(phase, total, true) === null, breathLabel(phase % 4, true) === 'Rest');
    assert.notEqual(breathSound(phase, total, false), null);
  }
});

test('pausing stops the sound at once, and going on never repeats the breath it is in', () => {
  const heard = [];
  let phase;
  const voice = createBreathVoice({ play: sound => heard.push(sound), stop: () => heard.push('stop') }, { total, gentle: false, on: true });
  const at = ms => { phase = phaseAt(ms, total); voice.enter(phase); };
  at(0); at(1500);
  voice.pause();
  assert.deepEqual(heard, ['in', 'stop']);
  at(1500); voice.resume(); at(1500); at(3999);
  assert.deepEqual(heard, ['in', 'stop'], 'The rest of this breath stays quiet');
  at(4000);
  assert.deepEqual(heard, ['in', 'stop', 'hold'], 'The next one is on time');
  // A phase that began in the same moment as Pause is not played, then or later.
  voice.pause(); at(8000); voice.resume(); at(8100);
  assert.deepEqual(heard.filter(sound => sound !== 'stop'), ['in', 'hold']);
  at(12000);
  assert.equal(heard.at(-1), 'hold');
});

test('sound can be turned off and on without a late or repeated cue', () => {
  assert.deepEqual(sounds(listen({ on: false })), []);
  const heard = listen({ step: 1, during: (ms, voice) => { if (ms === 1000) voice.setOn(false); if (ms === 5000) voice.setOn(true); } });
  assert.deepEqual(heard.slice(0, 3), [[0, 'in'], [1000, 'stop'], [8000, 'out']]);
});

test('nothing is heard before the first breath or after the last', () => {
  const heard = listen({ step: 1 });
  assert.deepEqual(heard[0], [0, 'in']);
  assert.deepEqual(heard.at(-1), [total, 'stop']);
  assert.deepEqual(sounds(listen({ until: -1 })), [], 'Stopping while settling in is silent');
});

test('the sounds are soft, end inside their phase, and start and stop without a click', () => {
  assert.equal(SAMPLE_RATE, WEB_SAMPLE_RATE, 'The bundled files are written at this rate');
  for (const sound of ['in', 'hold', 'out']) {
    const samples = breathSamples(sound);
    assert.ok(samples.length / SAMPLE_RATE * 1000 < SIDE_MS, sound);
    assert.ok(samples.every(value => Math.abs(value) <= 0.401), `${sound} is too loud`);
    // Heard with the box, not half a second behind it.
    const level = (from, to) => Math.sqrt(samples.slice(from * SAMPLE_RATE, to * SAMPLE_RATE).reduce((sum, value) => sum + value * value, 0) / ((to - from) * SAMPLE_RATE));
    assert.ok(level(0.1, 0.3) > 0.01, `${sound} starts late`);
    for (const value of [...samples.slice(0, 16), ...samples.slice(-16)]) assert.ok(Math.abs(value) < 0.01, `${sound} clicks`);
  }
});

test('the phone apps bundle exactly the sounds the browser makes', () => {
  for (const sound of ['in', 'hold', 'out']) {
    const bundled = readFileSync(new URL(`../assets/audio/breath-${sound}.wav`, import.meta.url));
    const made = Buffer.from(encodeWav(breathSamples(sound)));
    assert.equal(bundled.length, made.length, `${sound}: run npm run breath-sounds`);
    assert.equal(bundled.compare(made, 0, 44, 0, 44), 0);
    for (let at = 44; at < made.length; at += 2) {
      // Another version of the maths library may round the last bit differently.
      assert.ok(Math.abs(bundled.readInt16LE(at) - made.readInt16LE(at)) <= 1, `${sound}: run npm run breath-sounds`);
    }
  }
});
