import type { PracticeSettings } from './practiceTypes';

// The breathing guide's timing and geometry. Everything the animation reads each frame is a worklet,
// and nothing here is imported at run time, so tests can check it without React Native.
export const SIDE_MS = 4000;
export const ROUND_MS = SIDE_MS * 4;

/** 0 in. 1 hold. 2 out. 3 hold. The box makes a quarter turn on each. */
export type BreathSide = 0 | 1 | 2 | 3;
export type BoxGeometry = { side: number; corner: number; small: number; large: number };
/** The box drifts into motion before the first breath, and out of it after the last. */
export const SETTLE_MS = 4000;
export const CLOSING_MS = 2800;

/** Whole rounds only, so nobody is cut off mid-breath. One agreed minute is four rounds. */
export function breathingRounds(minutes: number | null): number {
  return Math.max(1, Math.round((minutes ?? 1) * 60_000 / ROUND_MS));
}

/** True when the session agreed to leave breath-holding out. The guide then rests on those sides instead. */
export function skipsHolds({ exact_task, technique, limits }: Pick<PracticeSettings, 'exact_task' | 'technique' | 'limits'>): boolean {
  return [exact_task, technique, limits].some(text =>
    /\b(?:no|not|never|without|avoid|skip|\w+n['’]t)\b[^.;!?\n]*\bhold/i.test(text ?? ''));
}

export function breathLabel(side: BreathSide, gentle: boolean): string {
  return side === 0 ? 'Breathe in' : side === 2 ? 'Breathe out' : gentle ? 'Rest' : 'Hold';
}

/** Where a moment falls in the pattern. Time before zero is the settling-in pause. */
export function breathAt(ms: number): { side: BreathSide; progress: number; round: number } {
  'worklet';
  const time = Math.max(0, ms);
  const within = time % ROUND_MS;
  const side = Math.floor(within / SIDE_MS) as BreathSide;
  const spent = within - side * SIDE_MS;
  return { side, progress: spent / SIDE_MS, round: Math.floor(time / ROUND_MS) };
}

/**
 * The side the box is on, counted from the first breath: -1 while settling in, and `rounds * 4` once the last round is over.
 * The sound follows this, so it begins exactly as the box and the ball do.
 */
export function phaseAt(ms: number, total: number): number {
  'worklet';
  return Math.max(-1, Math.min(total / SIDE_MS, Math.floor(ms / SIDE_MS)));
}
export type BreathSound = 'in' | 'hold' | 'out';
/** What is heard as a phase begins. Resting is silent, and so is everything around the breaths. */
export function breathSound(phase: number, total: number, gentle: boolean): BreathSound | null {
  if (phase < 0 || phase * SIDE_MS >= total) return null;
  const side = phase % 4 as BreathSide;
  return side === 0 ? 'in' : side === 2 ? 'out' : gentle ? null : 'hold';
}

/** What to prefill in the log. The person still reviews and saves it. */
export function breathResult(ms: number, rounds: number, agreedMinutes: number | null) {
  const completed = ms >= rounds * ROUND_MS;
  const measured = Math.max(0.5, Math.round(ms / 30_000) / 2);
  return { outcome: completed ? 'completed' as const : 'stopped_early' as const,
    minutes: completed ? agreedMinutes || measured : measured, seconds: Math.floor(ms / 1000) };
}
export type BreathResult = ReturnType<typeof breathResult>;

function clamp(value: number): number {
  'worklet';
  return Math.max(0, Math.min(1, value));
}
function ease(value: number): number {
  'worklet';
  return 0.5 - Math.cos(Math.PI * clamp(value)) / 2;
}

/** How full the breath is, from 0 to 1. */
export function fullness(ms: number): number {
  'worklet';
  const { side, progress } = breathAt(ms);
  return side === 0 ? ease(progress) : side === 1 ? 1 : side === 2 ? 1 - ease(progress) : 0;
}

const WORDS_EARLY = 500;
const WORDS_IN = 1400;
const WORDS_OUT = 1200;
const WORDS_GAP = 100;
/**
 * Which words are showing, and how clearly. -1 is settling in, `rounds * 4` is the goodbye.
 * They start to appear a little before their breath, so a long fade never makes the cue late.
 */
export function cueAt(ms: number, total: number): { cue: number; opacity: number } {
  'worklet';
  const last = total / SIDE_MS;
  const cue = Math.min(last, Math.max(-1, Math.floor((ms + WORDS_EARLY) / SIDE_MS)));
  const start = cue < 0 ? -SETTLE_MS : cue * SIDE_MS - WORDS_EARLY;
  const end = cue < 0 ? -WORDS_EARLY : cue === last ? Infinity : start + SIDE_MS;
  return { cue, opacity: ease(Math.min((ms - start) / WORDS_IN, (end - WORDS_GAP - ms) / WORDS_OUT)) };
}

/** One dot a round while they are easy to count, then about one a minute. */
export function progressDots(rounds: number): number {
  return rounds <= 8 ? rounds : Math.min(8, Math.round(rounds * SIDE_MS * 4 / 60_000));
}

/** The largest box that can turn all the way round inside the space it is given. */
export function boxGeometry(width: number, height: number): BoxGeometry {
  const side = Math.min(290, Math.max(0, Math.min(width / 1.3, height / BOX_ROOM)));
  return { side, corner: side * CORNER, small: side * 0.075, large: side * 0.19 };
}

// Everything about the roll is measured with the box side as 1.
const CORNER = 0.24;
const STRAIGHT = 1 - 2 * CORNER;
const BEND = 0.11 * Math.PI / 2;
/** From the start of one side to the start of the next. */
const LAP = STRAIGHT + BEND;
/** Space a turning box needs, as a share of its side. */
export const BOX_ROOM = 1.26;

/** Quarter turns made part way through a side. The box never stops, it only breathes in its speed. */
function turned(progress: number): number {
  'worklet';
  return progress - 0.5 * Math.sin(2 * Math.PI * progress) / (2 * Math.PI);
}

/**
 * Where the ball has rolled to during one quarter turn, sampled every 20ms. It clings to its corner while the
 * box lifts it, lets go, falls as if through honey, and rocks once. Every quarter repeats, so it is worked out once.
 */
const ROLL_STEP = 20;
const roll = (() => {
  const samples: number[] = [];
  let place = 0;
  let speed = 0;
  const quarters = 8;
  for (let quarter = 0; quarter < quarters; quarter++) {
    for (let ms = 0; ms < SIDE_MS; ms++) {
      if (quarter === quarters - 1 && ms % ROLL_STEP === 0) samples.push(place - quarter * LAP);
      const lap = Math.floor(place / LAP);
      const wall = lap + Math.max(0, place - lap * LAP - STRAIGHT) / BEND;
      const lean = (quarter + turned(ms / SIDE_MS) - wall) * Math.PI / 2;
      const letGo = lean * lean / (lean * lean + 0.09);
      speed += (3 * letGo * Math.sin(lean) - 3.4 * speed) / 1000;
      place += speed / 1000;
    }
  }
  return [...samples, samples[0] + LAP];
})();
function rolled(progress: number): number {
  'worklet';
  const at = clamp(progress) * (roll.length - 1);
  const index = Math.min(roll.length - 2, Math.floor(at));
  return roll[index] + (roll[index + 1] - roll[index]) * (at - index);
}

/** The scene's own time: it eases into motion while settling and glides to a stop at the end. */
export function sceneTime(ms: number, total: number): number {
  'worklet';
  if (ms < 0) {
    const left = Math.min(1, -ms / SETTLE_MS);
    return -SETTLE_MS * (left - 1.25 * left * left + 0.5 * left * left * left);
  }
  if (ms <= total) return ms;
  const spent = Math.min(1, (ms - total) / CLOSING_MS);
  return total + CLOSING_MS * 0.4 * (1 - (1 - spent) ** 2.5);
}

/** The box's angle in radians. Every quarter turn looks the same, so it only needs to count within one. */
export function boxAngle(ms: number, total: number): number {
  'worklet';
  const time = sceneTime(ms, total) / SIDE_MS;
  return turned(time - Math.floor(time)) * Math.PI / 2;
}

type Ball = { x: number; y: number; radius: number; heading: number; speed: number; spin: number };
/** The ball's place from the centre of the box, as seen on screen. */
export function ballAt(ms: number, total: number, box: BoxGeometry): Ball {
  'worklet';
  const time = sceneTime(ms, total) / SIDE_MS;
  const quarter = Math.floor(time);
  const progress = time - quarter;
  const place = rolled(progress);
  const lap = Math.floor(place / LAP);
  const along = place - lap * LAP;
  const bend = Math.max(0, along - STRAIGHT) / BEND * Math.PI / 2;
  const radius = box.small + (box.large - box.small) * fullness(Math.min(ms, total));
  // A little closer than its radius, so it always has some weight on the wall.
  const distance = radius * 0.95;
  const middle = box.side / 2 - box.corner;
  // Work it out on the bottom wall rolling right, then turn it with the box.
  const x = Math.min(along, STRAIGHT) * box.side - middle + (box.corner - distance) * Math.sin(bend);
  const y = middle + (box.corner - distance) * Math.cos(bend);
  const angle = (turned(progress) - lap) * Math.PI / 2;
  return { x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle), radius,
    heading: angle - bend,
    speed: (rolled(progress + 0.01) - rolled(progress - 0.01)) / 0.02 / (SIDE_MS / 1000),
    spin: (quarter * LAP + place) / 0.13 };
}

type BlobMood = { heading: number; stretch: number; wobble: number; quiver: number; spin?: number;
  /** The box around it. It is soft, so it presses into the walls and corners instead of passing through. */
  inside?: { x: number; y: number; angle: number; side: number; corner: number } };
/** A soft outline that never settles. `life` keeps running while the breath is paused, so it always looks awake. */
export function blobPath(centerX: number, centerY: number, radius: number, life: number, mood: BlobMood): string {
  'worklet';
  const points = 24;
  const seconds = life / 1000;
  const spin = mood.spin ?? 0;
  const inside = mood.inside;
  const cos = Math.cos(inside?.angle ?? 0);
  const sin = Math.sin(inside?.angle ?? 0);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let index = 0; index < points; index++) {
    const angle = index / points * 2 * Math.PI;
    const skin = angle - spin;
    const reach = radius * (1 + mood.stretch * Math.cos(2 * (angle - mood.heading)) + mood.wobble * (
      0.055 * Math.sin(2 * skin + seconds * 0.9) + 0.034 * Math.sin(3 * skin - seconds * 1.25 + 1.7) +
      0.01 * Math.sin(4 * skin + seconds * 1.8 + 0.6)) + mood.quiver * 0.013 * Math.sin(4 * angle - seconds * 6.5));
    let x = reach * Math.cos(angle);
    let y = reach * Math.sin(angle);
    if (inside) {
      // Measure from the middle of the box, turned level, then bring anything outside back to the wall.
      const fromX = centerX + x - inside.x;
      const fromY = centerY + y - inside.y;
      const across = fromX * cos + fromY * sin;
      const down = fromY * cos - fromX * sin;
      const flat = inside.side / 2 - inside.corner;
      const overX = across - Math.max(-flat, Math.min(flat, across));
      const overY = down - Math.max(-flat, Math.min(flat, down));
      const over = Math.hypot(overX, overY);
      // The push grows gradually near the wall, so the skin curves into it without a crease.
      const give = radius * 0.06;
      const back = over > 0 ? give * Math.log1p(Math.exp((over - inside.corner) / give)) / over : 0;
      x -= back * (overX * cos - overY * sin);
      y -= back * (overX * sin + overY * cos);
    }
    xs.push(centerX + x);
    ys.push(centerY + y);
  }
  const place = (value: number) => Math.round(value * 100) / 100;
  // Exact handle length for a circle, so a still shape is truly round.
  const handle = 4 / 3 * Math.tan(Math.PI / (2 * points)) / (2 * Math.sin(2 * Math.PI / points));
  let path = `M${place(xs[0])} ${place(ys[0])}`;
  for (let index = 0; index < points; index++) {
    const before = (index + points - 1) % points;
    const next = (index + 1) % points;
    const after = (index + 2) % points;
    path += `C${place(xs[index] + (xs[next] - xs[before]) * handle)} ${place(ys[index] + (ys[next] - ys[before]) * handle)} ` +
      `${place(xs[next] - (xs[after] - xs[index]) * handle)} ${place(ys[next] - (ys[after] - ys[index]) * handle)} ` +
      `${place(xs[next])} ${place(ys[next])}`;
  }
  return `${path}Z`;
}
