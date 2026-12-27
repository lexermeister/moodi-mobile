import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

const log = [];
globalThis.breathTest = { log, files: new Set() };
const stubs = {
  'expo-audio': `const { log } = globalThis.breathTest;
    export const setAudioModeAsync = async mode => { log.push(['mode', mode]); if (globalThis.breathTest.refuse) throw new Error('No audio session'); };
    export const createAudioPlayer = (source, options) => {
      if (globalThis.breathTest.broken) throw new Error('No player');
      const say = (what, ...more) => log.push([what, source, ...more]);
      say('load', options);
      return { play: () => say('play'), pause: () => say('pause'), seekTo: async at => { say('seek', at); }, remove: () => say('remove') };
    };`,
  'expo-file-system': `const { files } = globalThis.breathTest;
    export const Paths = { document: '/documents' };
    export class File { constructor(folder, name) { this.path = folder + '/' + name; }
      get exists() { return files.has(this.path); } create() { files.add(this.path); } delete() { files.delete(this.path); } }`,
};
// Node has neither Metro's extensionless imports nor its bundled sounds.
globalThis.require = path => path.match(/breath-(\w+)\.wav$/)[1];
registerHooks({ resolve(specifier, context, next) {
  if (specifier in stubs) return { url: `data:text/javascript,${encodeURIComponent(stubs[specifier])}`, shortCircuit: true };
  if (specifier.startsWith('.') && context.parentURL?.startsWith('file:')) {
    const candidate = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });
const native = await import('../src/features/actions/breathSpeaker.ts');
const web = await import('../src/features/actions/breathSpeaker.web.ts');
const said = () => log.splice(0).map(([what, source]) => source === undefined || what === 'mode' ? what : `${what} ${source}`);

test('on a phone each breath plays its own sound, and stopping leaves it ready to start again', () => {
  native.unlockBreathSpeaker();
  native.breathSpeaker.play('in');
  assert.deepEqual(said(), [], 'Nothing is loaded or heard before the guide is open');
  native.openBreathSpeaker();
  native.openBreathSpeaker();
  const [, mode] = log[0];
  assert.deepEqual([mode.playsInSilentMode, mode.interruptionMode, mode.shouldPlayInBackground, mode.allowsRecording], [false, 'mixWithOthers', false, false]);
  assert.deepEqual(said(), ['mode', 'load in', 'load hold', 'load out']);
  native.breathSpeaker.play('in');
  native.breathSpeaker.play('hold');
  assert.deepEqual(said(), ['play in', 'pause in', 'seek in', 'play hold'], 'One sound at a time');
  native.breathSpeaker.stop();
  native.breathSpeaker.stop();
  assert.deepEqual(said(), ['pause hold', 'seek hold']);
});

test('on a phone closing the guide stops and lets go of every sound', () => {
  native.breathSpeaker.play('out');
  said();
  native.closeBreathSpeaker();
  assert.deepEqual(said(), ['pause out', 'seek out', 'remove in', 'remove hold', 'remove out']);
  native.breathSpeaker.play('in');
  native.closeBreathSpeaker();
  assert.deepEqual(said(), [], 'A cue that arrives late is not heard');
});

test('a phone that cannot play the sounds stays silent', async () => {
  globalThis.breathTest.refuse = true;
  native.openBreathSpeaker();
  await Promise.resolve();
  native.closeBreathSpeaker();
  globalThis.breathTest.broken = true;
  native.openBreathSpeaker();
  native.breathSpeaker.play('in');
  native.breathSpeaker.stop();
  native.closeBreathSpeaker();
  assert.equal(said().some(line => line.startsWith('play')), false);
});

test('the choice of sound is kept on a phone', () => {
  assert.equal(native.soundMemory.read(), true);
  native.soundMemory.write(false);
  native.soundMemory.write(false);
  assert.equal(native.soundMemory.read(), false);
  native.soundMemory.write(true);
  assert.equal(native.soundMemory.read(), true);
});

class FakeContext {
  static made = [];
  static startsAs = 'running';
  state = 'suspended';
  currentTime = 5;
  destination = {};
  log = [];
  constructor() { FakeContext.made.push(this); }
  async resume() { this.state = FakeContext.startsAs; this.log.push('resume'); }
  async suspend() { this.state = 'suspended'; this.log.push('suspend'); }
  createBuffer(channels, length, rate) { const data = new Float32Array(length); return { length, rate, getChannelData: () => data }; }
  createGain() { return { gain: { setValueAtTime() {}, linearRampToValueAtTime: (value, at) => this.log.push(`fade to ${value} by ${at.toFixed(2)}`) }, connect: next => next }; }
  createBufferSource() {
    const context = this;
    return { buffer: null, connect: next => next, start() { context.log.push(`start ${(this.buffer.length / this.buffer.rate).toFixed(1)}s`); },
      stop(at) { context.log.push(`stop at ${at.toFixed(2)}`); } };
  }
}
const heard = () => FakeContext.made[0].log.splice(0);

test('a browser without sound shows the guide in silence', () => {
  assert.equal(typeof AudioContext, 'undefined');
  web.openBreathSpeaker();
  web.breathSpeaker.play('in');
  web.breathSpeaker.stop();
  web.closeBreathSpeaker();
  assert.equal(web.soundMemory.read(), true);
  web.soundMemory.write(false);
});

test('a browser makes sound only after the press, fades it when stopped, and rests when the guide closes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  globalThis.AudioContext = FakeContext;
  web.breathSpeaker.play('in');
  assert.equal(FakeContext.made.length, 0, 'Nothing starts by itself');
  web.unlockBreathSpeaker();
  await Promise.resolve();
  web.openBreathSpeaker();
  assert.equal(FakeContext.made.length, 1);
  assert.deepEqual(heard(), ['resume']);
  web.breathSpeaker.play('in');
  web.breathSpeaker.play('hold');
  assert.deepEqual(heard(), ['start 3.5s', 'fade to 0 by 5.04', 'stop at 5.04', 'start 0.5s'], 'One sound at a time');
  web.closeBreathSpeaker();
  assert.deepEqual(heard(), ['fade to 0 by 5.04', 'stop at 5.04']);
  web.breathSpeaker.play('out');
  t.mock.timers.tick(100);
  assert.deepEqual(heard(), ['suspend'], 'A cue that arrives late is not heard');
});

test('a browser that is holding sound back never lets a cue out late', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  FakeContext.startsAs = 'suspended';
  web.openBreathSpeaker();
  web.breathSpeaker.play('in');
  assert.equal(heard().some(line => line.startsWith('start')), false);
  FakeContext.startsAs = 'running';
  web.breathSpeaker.play('hold');
  await Promise.resolve();
  assert.equal(heard().some(line => line.startsWith('start')), false, 'This breath stays silent');
  web.breathSpeaker.play('out');
  assert.deepEqual(heard(), ['start 3.5s'], 'The next one is on time');
  // Closed and started again at once: the pending rest must not silence the new round.
  web.closeBreathSpeaker();
  web.openBreathSpeaker();
  t.mock.timers.tick(1000);
  assert.equal(heard().includes('suspend'), false);
  web.closeBreathSpeaker();
});
