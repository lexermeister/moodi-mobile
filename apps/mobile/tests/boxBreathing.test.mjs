import assert from 'node:assert/strict';
import test from 'node:test';
import { ballAt, blobPath, BOX_ROOM, boxAngle, boxGeometry, breathAt, breathingRounds, breathLabel, breathResult, CLOSING_MS, cueAt,
  fullness, progressDots, ROUND_MS, sceneTime, SETTLE_MS, SIDE_MS, skipsHolds } from '../src/features/actions/boxBreathing.ts';

const box = boxGeometry(374, 420);
const total = 4 * ROUND_MS;
const near = (actual, expected, tolerance = 0.01) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not close to ${expected}`);

test('the agreed minutes become whole rounds', () => {
  assert.equal(breathingRounds(1), 4);
  assert.equal(breathingRounds(2), 8);
  assert.equal(breathingRounds(5), 19);
  assert.equal(breathingRounds(null), 4);
  assert.equal(breathingRounds(0), 1);
});

test('each round is in, hold, out, hold, four seconds each', () => {
  assert.deepEqual(breathAt(0), { side: 0, progress: 0, round: 0 });
  assert.deepEqual([0, 1, 2, 3].map(side => breathLabel(breathAt(side * SIDE_MS).side, false)),
    ['Breathe in', 'Hold', 'Breathe out', 'Hold']);
  assert.deepEqual(breathAt(ROUND_MS), { side: 0, progress: 0, round: 1 });
  assert.deepEqual(breathAt(-1500), { side: 0, progress: 0, round: 0 });
  assert.deepEqual([0, 1, 1.5, 2, 3, 3.5].map(side => Math.round(fullness(side * SIDE_MS) * 100) / 100), [0, 1, 1, 1, 0, 0]);
});

test('a session that ruled out breath-holding is never told to hold', () => {
  const agreed = { exact_task: 'Practise comfortable breathing for two minutes', technique: 'Comfortable breathing', limits: null };
  for (const limits of ['No breath-holding. Stop if uncomfortable.', 'Do not hold your breath', "Don't hold the breath",
    'Keep it comfortable, without holding or forcing it', 'Avoid breath holds']) {
    assert.equal(skipsHolds({ ...agreed, limits }), true, limits);
  }
  assert.equal(skipsHolds({ ...agreed, technique: 'Breathe normally without holding' }), true);
  for (const limits of [null, 'Do not make feeling calm a condition of speaking.', 'Hold for four counts',
    'No rush. Hold for four counts.']) {
    assert.equal(skipsHolds({ ...agreed, limits }), false, String(limits));
  }
  assert.deepEqual([0, 1, 2, 3].map(side => breathLabel(side, true)), ['Breathe in', 'Rest', 'Breathe out', 'Rest']);
});

test('the words fade slowly, change only while hidden, and are readable as their breath begins', () => {
  let previous = cueAt(-SETTLE_MS, total);
  assert.deepEqual(previous, { cue: -1, opacity: 0 });
  for (let ms = -SETTLE_MS; ms <= total + CLOSING_MS; ms += 10) {
    const next = cueAt(ms, total);
    assert.ok(Math.abs(next.opacity - previous.opacity) < 0.02, `a sudden change at ${ms}`);
    if (next.cue !== previous.cue) assert.ok(next.opacity < 0.01 && previous.opacity < 0.01, `words swap in sight at ${ms}`);
    previous = next;
  }
  for (let side = 0; side < 16; side++) {
    assert.equal(cueAt(side * SIDE_MS, total).cue, side);
    assert.ok(cueAt(side * SIDE_MS, total).opacity > 0.2);
    assert.ok(cueAt(side * SIDE_MS + 900, total).opacity > 0.99);
  }
  assert.deepEqual(cueAt(total + CLOSING_MS, total), { cue: 16, opacity: 1 });
});

test('the box makes a quarter turn on each side and never stops part way', () => {
  for (let side = 0; side < 16; side++) near(boxAngle(side * SIDE_MS, total), 0, 1e-6);
  near(boxAngle(SIDE_MS / 2, total), Math.PI / 4, 1e-6);
  for (let ms = 20; ms <= total; ms += 20) {
    const moved = (boxAngle(ms, total) - boxAngle(ms - 20, total) + Math.PI / 2) % (Math.PI / 2);
    assert.ok(moved > 0.003 && moved < 0.013, `${moved} at ${ms}`);
  }
  assert.equal(sceneTime(total + CLOSING_MS, total), sceneTime(total + CLOSING_MS * 2, total));
});

test('the ball rolls down to the lowest corner, then waits there for the next turn', () => {
  for (let side = 0; side < 16; side++) {
    const at = progress => ballAt((side + progress) * SIDE_MS, total, box);
    assert.ok(at(0).x < 0 && at(0).y > 0, 'starts low on the left');
    const lifted = Math.min(at(0.2).y, at(0.3).y, at(0.4).y, at(0.5).y);
    assert.ok(at(0.7).y > lifted + box.side * 0.08, 'is lifted, then falls');
    assert.ok(at(0.4).speed > 0.2 && Math.abs(at(0.95).speed) < 0.12, 'settles');
  }
  near(ballAt(0, total, box).radius, box.small);
  near(ballAt(1.5 * SIDE_MS, total, box).radius, box.large);
  near(ballAt(3.5 * SIDE_MS, total, box).radius, box.small);
  near(ballAt(total + CLOSING_MS, total, box).radius, box.small);
});

test('the ball never jumps or turns suddenly, from settling in to the end', () => {
  let previous = ballAt(-SETTLE_MS, total, box);
  for (let ms = 16 - SETTLE_MS; ms <= total + CLOSING_MS; ms += 16) {
    const next = ballAt(ms, total, box);
    assert.ok(Math.hypot(next.x - previous.x, next.y - previous.y) < 4, `jump at ${ms}`);
    assert.ok(Math.abs(next.radius - previous.radius) < 0.6, `size jump at ${ms}`);
    assert.ok(Math.abs(next.spin - previous.spin) < 0.12, `spin jump at ${ms}`);
    assert.ok(Math.abs(next.speed - previous.speed) < 0.05, `speed jump at ${ms}`);
    previous = next;
  }
});

test('the ball stays inside the box at every moment and size', () => {
  for (const [width, height] of [[320, 220], [374, 420], [410, 380], [700, 330]]) {
    const geometry = boxGeometry(width, height);
    const half = geometry.side / 2;
    const corner = geometry.corner;
    assert.ok(geometry.side * BOX_ROOM <= height + 0.01 && geometry.side * BOX_ROOM <= width, `${width}x${height}`);
    assert.ok(((half - corner) * Math.SQRT2 + corner) * 2 <= geometry.side * BOX_ROOM, 'a turned box fits its room');
    for (let ms = -SETTLE_MS; ms <= ROUND_MS * 2; ms += 90) {
      const { x, y, radius, heading, speed, spin } = ballAt(ms, total, geometry);
      const angle = boxAngle(ms, total);
      const path = blobPath(x, y, radius, ms + 5000, { heading, stretch: 0.13 * speed, wobble: 1, quiver: 1, spin,
        inside: { x: 0, y: 0, angle, side: geometry.side, corner } });
      for (const [, px, py] of path.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=C|Z)/g)) {
        const across = Math.abs(px * Math.cos(angle) + py * Math.sin(angle));
        const down = Math.abs(py * Math.cos(angle) - px * Math.sin(angle));
        const outside = across > half - corner && down > half - corner
          ? Math.hypot(across - half + corner, down - half + corner) - corner : Math.max(across, down) - half;
        assert.ok(outside < 0.05, `${outside} outside at ${ms} on ${width}x${height}`);
      }
    }
  }
});

test('progress is one dot a round, then about one a minute', () => {
  assert.deepEqual([1, 4, 8, 11, 19, 38, 225].map(progressDots), [1, 4, 8, 3, 5, 8, 8]);
});

test('the ball is a soft closed shape that keeps changing and never folds', () => {
  const shape = (life, options = {}) => blobPath(100, 100, 40, life, { heading: 0, stretch: 0.06, wobble: 1, quiver: 1, ...options });
  const radii = path => [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)(?=C|Z)/g)].map(([, x, y]) => Math.hypot(x - 100, y - 100));
  assert.notEqual(shape(0), shape(400));
  for (let life = 0; life < 20000; life += 370) {
    const path = shape(life);
    assert.match(path, /^M.*Z$/);
    assert.doesNotMatch(path, /NaN|Infinity|e-/);
    const all = radii(path);
    assert.ok(all.length >= 10);
    assert.ok(Math.min(...all) > 40 * 0.75 && Math.max(...all) < 40 * 1.25);
    assert.ok(Math.max(...all) - Math.min(...all) > 1, 'too round');
  }
  const still = radii(shape(0, { stretch: 0, wobble: 0, quiver: 0 }));
  near(Math.max(...still), Math.min(...still), 0.05);
});

test('the log starts from what was actually done', () => {
  assert.deepEqual(breathResult(4 * ROUND_MS, 4, 1), { outcome: 'completed', minutes: 1, seconds: 64 });
  assert.deepEqual(breathResult(4 * ROUND_MS, 4, null), { outcome: 'completed', minutes: 1, seconds: 64 });
  assert.deepEqual(breathResult(20_500, 8, 2), { outcome: 'stopped_early', minutes: 0.5, seconds: 20 });
  assert.deepEqual(breathResult(92_000, 8, 2), { outcome: 'stopped_early', minutes: 1.5, seconds: 92 });
});
