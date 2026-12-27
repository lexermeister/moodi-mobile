// Writes the breathing guide's sounds for the phone apps. The browser works out the same samples itself.
import { mkdirSync, writeFileSync } from 'node:fs';
import { breathSamples } from '../src/features/actions/breathSamples.ts';
import { encodeWav } from '../src/features/recordings/wavEncoding.ts';

const folder = new URL('../assets/audio/', import.meta.url);
mkdirSync(folder, { recursive: true });
for (const sound of ['in', 'hold', 'out']) {
  const file = new URL(`breath-${sound}.wav`, folder);
  writeFileSync(file, Buffer.from(encodeWav(breathSamples(sound))));
  console.log(file.pathname);
}
