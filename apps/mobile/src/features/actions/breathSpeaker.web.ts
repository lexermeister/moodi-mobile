import type { BreathSound } from './boxBreathing';
import { breathSamples, SAMPLE_RATE } from './breathSamples';
import type { BreathSpeaker } from './breathVoice';

/** Long enough to have no click, far too short to be heard as going on. */
const FADE_SECONDS = 0.04;
const storageKey = 'moodi.breathing-sound';
const ignore = () => undefined;
let context: AudioContext | null = null;
let sounds: Record<BreathSound, AudioBuffer> | null = null;
let playing: { source: AudioBufferSourceNode; level: GainNode } | null = null;
let open = false;
let sleeping: ReturnType<typeof setTimeout> | undefined;

/** Call this in the press itself: a browser stays silent until someone asks for sound. */
export function openBreathSpeaker() {
  clearTimeout(sleeping);
  open = true;
  try {
    context ??= new AudioContext();
    if (context.state !== 'running') void context.resume().catch(ignore);
    if (sounds) return;
    const make = (sound: BreathSound) => {
      const samples = breathSamples(sound);
      const buffer = context!.createBuffer(1, samples.length, SAMPLE_RATE);
      buffer.getChannelData(0).set(samples);
      return buffer;
    };
    sounds = { in: make('in'), hold: make('hold'), out: make('out') };
  } catch { sounds = null; }
}
export const unlockBreathSpeaker = openBreathSpeaker;

export const breathSpeaker: BreathSpeaker = {
  play(sound) {
    breathSpeaker.stop();
    if (!open || !context || !sounds) return;
    // Anything started now would come out late, whenever the browser lets go. This breath stays silent instead.
    if (context.state !== 'running') { void context.resume().catch(ignore); return; }
    try {
      const source = context.createBufferSource();
      const level = context.createGain();
      source.buffer = sounds[sound];
      source.connect(level).connect(context.destination);
      source.start();
      playing = { source, level };
    } catch { playing = null; }
  },
  stop() {
    if (!playing || !context) return;
    const { source, level } = playing;
    playing = null;
    try {
      const now = context.currentTime;
      level.gain.setValueAtTime(1, now);
      level.gain.linearRampToValueAtTime(0, now + FADE_SECONDS);
      source.stop(now + FADE_SECONDS);
    } catch { /* It is already silent. */ }
  },
};

export function closeBreathSpeaker() {
  breathSpeaker.stop();
  open = false;
  clearTimeout(sleeping);
  // The browser lets go of the speaker once the last sound has faded.
  sleeping = setTimeout(() => { void context?.suspend().catch(ignore); }, FADE_SECONDS * 2000);
}

/** Lasts between visits. A browser that cannot keep it uses the sound, which can always be turned off. */
export const soundMemory = {
  read() { try { return localStorage.getItem(storageKey) !== 'off'; } catch { return true; } },
  write(on: boolean) { try { localStorage.setItem(storageKey, on ? 'on' : 'off'); } catch { /* Lasts for this page. */ } },
};
