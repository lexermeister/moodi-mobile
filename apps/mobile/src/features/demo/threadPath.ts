/**
 * The line on the welcome screen. One thread comes in from the top, underlines “Remember”, ticks off “Do”,
 * loops back beside “Reflect” and runs into the demo button. It follows the measured words, so it fits
 * any screen, font and text size.
 */
export type Box = { x: number; y: number; width: number; height: number };
export type Strand = { d: string; length: number };
/** `last` leaves the loop over the top of `first`, so the two are drawn separately. */
export type Thread = { first: Strand; last: Strand; stroke: number };

/** The thread passes here on its way to the button. Text beside it ends before this. */
export const THREAD_LANE = 72;
const DO_HEIGHT = 65;

/** A point the thread passes through. Headings are in degrees, clockwise from pointing right. */
type Knot = { x: number; y: number; heading: number; leave?: number; before?: number; after?: number };

export function welcomeThread(width: number, button: number, remember: Box, act: Box, reflect: Box): Thread {
  const unit = act.height / DO_HEIGHT;
  const stroke = 12 * unit;
  const edge = 12;
  const lane = width - 24 - 26 * unit;

  const underline = remember.y + remember.height;
  const strike = act.y + act.height * 0.53;
  const tick = { x: act.x + act.width + 58 * unit, y: act.y + act.height * 0.86 };
  // Its long side stops short of the underline above.
  const rise = Math.min(60 * unit, tick.y - underline - stroke - 12 * unit);
  const loop = { size: 23 * unit, x: lane - 50 * unit, y: reflect.y + reflect.height * 0.52 };
  const rightTurn = (tick.y - rise + loop.y) / 2 + 6 * unit;
  const leftTurn = (strike - underline) * 0.42;

  const fall = loop.y - rightTurn;
  const knots: Knot[] = [
    { x: width * 0.6, y: -stroke * 2, heading: 58, after: 60 * unit },
    { x: width - edge, y: remember.y + remember.height * 0.3, heading: 90, before: Math.max(40 * unit, remember.y * 0.4), after: 32 * unit },
    // Under the longest word it ripples like Moodi’s own wave.
    { x: width * 0.72, y: underline + unit, heading: 176, before: 62 * unit, after: width * 0.08 },
    { x: width * 0.5, y: underline + 3 * unit, heading: 184, before: width * 0.08, after: width * 0.08 },
    { x: width * 0.29, y: underline + 2 * unit, heading: 179, before: width * 0.08, after: width * 0.13 },
    { x: edge, y: (underline + strike) / 2, heading: 90, before: leftTurn, after: leftTurn },
    { x: act.x + act.width * 0.6, y: strike, heading: -3, before: 34 * unit, after: 34 * unit },
    { x: tick.x - 14 * unit, y: tick.y - 17 * unit, heading: 50, before: 27 * unit, after: 4 * unit },
    { x: tick.x, y: tick.y, heading: 50, leave: -45, before: 6 * unit, after: 8 * unit },
    { x: tick.x + rise * 0.9, y: tick.y - rise * 0.9, heading: -45, before: 10 * unit, after: 46 * unit },
    { x: width - edge, y: rightTurn, heading: 92, before: (rightTurn - tick.y + rise) * 0.66, after: fall * 0.55 + 8 * unit },
    { x: loop.x + 2 * unit, y: loop.y + loop.size, heading: 182, before: 50 * unit, after: loop.size * 0.55 },
    { x: loop.x - loop.size, y: loop.y, heading: -90, before: loop.size * 0.55, after: loop.size * 0.55 },
    { x: loop.x, y: loop.y - loop.size, heading: 0, before: loop.size * 0.55, after: loop.size * 0.8 },
  ];
  const home: Knot[] = [
    knots[knots.length - 1],
    { x: lane + 4 * unit, y: loop.y + loop.size + 34 * unit, heading: 90, before: loop.size * 1.7, after: (button - loop.y) * 0.22 },
    { x: lane, y: button, heading: 90, before: (button - loop.y) * 0.22 },
  ];
  return { first: strand(knots), last: strand(home), stroke };
}

function strand(knots: Knot[]): Strand {
  let d = `M${round(knots[0].x)} ${round(knots[0].y)}`;
  let length = 0;
  for (let i = 1; i < knots.length; i++) {
    const from = knots[i - 1];
    const to = knots[i];
    const out = radians(from.leave ?? from.heading);
    const into = radians(to.heading);
    const curve = [
      [from.x, from.y],
      [from.x + Math.cos(out) * (from.after ?? 0), from.y + Math.sin(out) * (from.after ?? 0)],
      [to.x - Math.cos(into) * (to.before ?? 0), to.y - Math.sin(into) * (to.before ?? 0)],
      [to.x, to.y],
    ];
    d += ' C' + curve.slice(1).map(([x, y]) => `${round(x)} ${round(y)}`).join(' ');
    length += curveLength(curve);
  }
  return { d, length };
}

function curveLength(curve: number[][]) {
  const steps = 32;
  let length = 0;
  let previous = curve[0];
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const weights = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t ** 2 * (1 - t), t ** 3];
    const point = [0, 1].map(axis => weights.reduce((sum, weight, i) => sum + weight * curve[i][axis], 0));
    length += Math.hypot(point[0] - previous[0], point[1] - previous[1]);
    previous = point;
  }
  return length;
}

const radians = (degrees: number) => degrees * Math.PI / 180;
const round = (value: number) => Math.round(value * 10) / 10;
