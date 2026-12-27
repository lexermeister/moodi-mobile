import { breathSound, type BreathSound } from './boxBreathing.ts';

/** Where the sounds go: expo-audio on a phone, Web Audio in a browser. Neither ever throws, so a silent device just shows the guide. */
export type BreathSpeaker = { play: (sound: BreathSound) => void; stop: () => void };

/**
 * The guide's sound. It has no clock of its own: the guide says which phase just began, and one short sound answers.
 * Whatever stops the breath stops the sound at once, and a breath that is already under way is never started again.
 */
export function createBreathVoice(speaker: BreathSpeaker, { total, gentle, on }: { total: number; gentle: boolean; on: boolean }) {
  let phase = -1;
  let running = true;
  let audible = on;
  return {
    enter(next: number) {
      if (next === phase) return;
      phase = next;
      const sound = running && audible ? breathSound(phase, total, gentle) : null;
      if (sound) speaker.play(sound); else speaker.stop();
    },
    pause() { running = false; speaker.stop(); },
    resume() { running = true; },
    setOn(next: boolean) { audible = next; if (!next) speaker.stop(); },
  };
}
