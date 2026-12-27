import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import type { BreathSound } from './boxBreathing';
import type { BreathSpeaker } from './breathVoice';

const files: Record<BreathSound, number> = {
  in: require('../../../assets/audio/breath-in.wav'),
  hold: require('../../../assets/audio/breath-hold.wav'),
  out: require('../../../assets/audio/breath-out.wav'),
};
const ignore = () => undefined;
let players: Record<BreathSound, AudioPlayer> | null = null;
let playing: AudioPlayer | null = null;

/** Only a browser needs the press that starts the guide. */
export const unlockBreathSpeaker = ignore;

/** Loads the sounds while the guide settles in. Without them the guide is the same, only silent. */
export function openBreathSpeaker() {
  if (players) return;
  try {
    // Quiet when the phone is, beside music that is already on, and never in the background.
    // A recording and its playback each set their own mode before they start, so there is nothing to put back.
    void setAudioModeAsync({ allowsRecording: false, allowsBackgroundRecording: false, interruptionMode: 'mixWithOthers',
      playsInSilentMode: false, shouldPlayInBackground: false, shouldRouteThroughEarpiece: false }).catch(ignore);
    const load = (sound: BreathSound) => createAudioPlayer(files[sound], { keepAudioSessionActive: true });
    players = { in: load('in'), hold: load('hold'), out: load('out') };
  } catch { players = null; }
}

export const breathSpeaker: BreathSpeaker = {
  play(sound) {
    breathSpeaker.stop();
    if (!players) return;
    try { playing = players[sound]; playing.play(); } catch { playing = null; }
  },
  stop() {
    const player = playing;
    playing = null;
    // Rewound now, so the next time it can start without waiting.
    try { player?.pause(); void player?.seekTo(0).catch(ignore); } catch { /* It is already silent. */ }
  },
};

export function closeBreathSpeaker() {
  breathSpeaker.stop();
  const open = players;
  players = null;
  for (const player of open ? Object.values(open) : []) try { player.remove(); } catch { /* It is already gone. */ }
}

const off = new File(Paths.document, 'breathing-sound-off');
/** Lasts between visits. A phone that cannot keep it uses the sound, which can always be turned off. */
export const soundMemory = {
  read() { try { return !off.exists; } catch { return true; } },
  write(on: boolean) { try { if (on === off.exists) { if (on) off.delete(); else off.create(); } } catch { /* Lasts until the app closes. */ } },
};
