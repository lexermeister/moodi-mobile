import type { BreathSound } from './boxBreathing';

// Moodi's own breath sounds, worked out here from noise. Nothing is recorded, downloaded or borrowed.
// `npm run breath-sounds` writes the same samples to assets/audio for the phone apps.
export const SAMPLE_RATE = 16_000;
/** Each breath ends a little before its four seconds do, so the next sound starts from silence. */
const seconds: Record<BreathSound, number> = { in: 3.5, hold: 0.5, out: 3.5 };
const LOUDEST = 0.4;
/** Quick enough to be heard as the box starts to turn, slow enough to have no edge. */
const ONSET = 0.22;
const FADE = 0.6;

/** Repeats exactly, so the bundled files can be checked against this. */
function noise(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x80000000 - 1;
  };
}
const ease = (value: number) => 0.5 - Math.cos(Math.PI * Math.max(0, Math.min(1, value))) / 2;

/** Air: noise through a soft band that opens upward as the breath comes in, and settles down as it goes out. */
function air(sound: 'in' | 'out') {
  const samples = new Float32Array(Math.round(seconds[sound] * SAMPLE_RATE));
  const next = noise(sound === 'in' ? 7 : 19);
  const bands = [[0, 0], [0, 0]];
  for (let index = 0; index < samples.length; index++) {
    const progress = index / samples.length;
    const center = sound === 'in' ? 380 + 620 * ease(progress) : 860 - 540 * ease(progress);
    const pace = 2 * Math.sin(Math.PI * center / SAMPLE_RATE);
    let value = next();
    // The same band twice, so what is left is a breath and not a hiss.
    for (const band of bands) {
      band[0] += pace * band[1];
      band[1] += pace * (value - band[0] - 1.1 * band[1]);
      value = band[1];
    }
    const time = index / SAMPLE_RATE;
    const swell = 0.3 + 0.7 * ease(sound === 'in' ? progress / 0.8 : 1 - progress);
    samples[index] = value * swell * ease(time / ONSET) * ease((seconds[sound] - time) / FADE);
  }
  return samples;
}

/** A soft, low touch that says the breath has stopped moving. */
function touch() {
  const samples = new Float32Array(Math.round(seconds.hold * SAMPLE_RATE));
  for (let index = 0; index < samples.length; index++) {
    const time = index / SAMPLE_RATE;
    samples[index] = Math.sin(2 * Math.PI * 300 * time) * ease(time / 0.02) * Math.exp(-time / 0.07) * ease((seconds.hold - time) / 0.1);
  }
  return samples;
}

export function breathSamples(sound: BreathSound): Float32Array {
  const samples = sound === 'hold' ? touch() : air(sound);
  const peak = samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  const level = (sound === 'hold' ? 0.6 : 1) * LOUDEST / peak;
  return samples.map(value => value * level);
}
