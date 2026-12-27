import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THREAD_LANE, welcomeThread } from '../src/features/demo/threadPath.ts';

// Words measured in the browser: a small phone, a phone, the desktop frame and a narrow tablet.
const screens = [
  { width: 320, button: 416, height: 54, x: 24, y: [100, 171, 242], widths: [243, 70, 161] },
  { width: 390, button: 710, height: 65, x: 24, y: [172, 333, 492], widths: [293, 84, 194] },
  { width: 408, button: 494, height: 65, x: 24, y: [100, 216, 333], widths: [293, 84, 194] },
  { width: 500, button: 890, height: 65, x: 24, y: [258, 417, 576], widths: [293, 84, 194] },
];

function draw({ width, button, height, x, y, widths }) {
  const boxes = y.map((top, i) => ({ x, y: top, width: widths[i], height }));
  return { boxes, ...welcomeThread(width, button, ...boxes) };
}

/** Points along a path of cubic curves. */
function trace({ d }) {
  const [start, ...curves] = d.slice(1).split(' C').map(part => part.split(' ').map(Number));
  let from = start;
  return curves.flatMap(([ax, ay, bx, by, x, y]) => {
    const [sx, sy] = from;
    from = [x, y];
    return Array.from({ length: 41 }, (_, i) => {
      const t = i / 40, u = 1 - t;
      const at = (p, a, b, q) => u ** 3 * p + 3 * t * u ** 2 * a + 3 * t ** 2 * u * b + t ** 3 * q;
      return [at(sx, ax, bx, x), at(sy, ay, by, y)];
    });
  });
}

test('one unbroken thread runs from above the screen into the demo button', () => {
  for (const screen of screens) {
    const { first, last, stroke } = draw(screen);
    const line = trace(first), end = trace(last);
    assert.ok([...line, ...end].flat().every(Number.isFinite));
    assert.ok(line[0][1] < -stroke / 2, 'starts out of sight');
    assert.deepEqual(line.at(-1), end[0]);
    const [x, y] = end.at(-1);
    assert.equal(y, screen.button);
    // Clear of the button's rounded corner.
    assert.ok(x > 24 && x + stroke / 2 < screen.width - 24 - 14, 'lands on the button at ' + screen.width);
    assert.ok([...line, ...end].every(([px]) => px >= stroke / 2 && px <= screen.width - stroke / 2), 'stays on screen at ' + screen.width);
  }
});

test('the drawn length matches the path, so the thread finishes without a gap', () => {
  for (const screen of screens) {
    const { first, last } = draw(screen);
    for (const strand of [first, last]) {
      const points = trace(strand);
      const length = points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i][0], y - points[i][1]), 0);
      assert.ok(Math.abs(length - strand.length) < 1, `${length} and ${strand.length}`);
    }
  }
});

test('the thread passes the words and the sentence without touching their reading', () => {
  for (const screen of screens) {
    const { boxes: [remember, act, reflect], first, last, stroke } = draw(screen);
    const inside = (box, [x, y]) => x > box.x && x < box.x + box.width && y > box.y + 6 && y < box.y + box.height * 0.9;
    const line = trace(first), end = trace(last);
    assert.ok(!line.some(point => inside(remember, point)), 'underlines Remember');
    assert.ok(line.some(point => inside(act, point)), 'runs through Do');
    assert.ok(![...line, ...end].some(point => inside(reflect, point)), 'loops beside Reflect');
    // The tick keeps clear of the underline above it.
    const right = ([x]) => x > act.x + act.width + stroke && x < screen.width * 0.72;
    const underline = Math.max(...line.filter(p => right(p) && p[1] < remember.y + remember.height + stroke).map(p => p[1]));
    const tick = Math.min(...line.filter(p => right(p) && p[1] > remember.y + remember.height + stroke).map(p => p[1]));
    assert.ok(tick - underline > stroke, `${tick - underline} at ${screen.width}`);
    // The sentence ends where the thread's lane begins.
    const beside = end.filter(([, y]) => y > reflect.y + reflect.height + 16);
    assert.ok(beside.length && beside.every(([x]) => x - stroke / 2 > screen.width - THREAD_LANE + 8), 'lane at ' + screen.width);
  }
});

const source = path => readFileSync(new URL('../src/features/demo/' + path, import.meta.url), 'utf8');

test('web and native open on the same welcome with the demo first', () => {
  const welcome = source('WelcomeScreen.tsx');
  const labels = [...welcome.matchAll(/<Button label="([^"]+)"( variant="tertiary")?/g)].map(match => [match[1], !!match[2]]);
  assert.deepEqual(labels, [['Try the demo', false], ['Sign in with an invitation', true]]);
  assert.match(welcome, /useReducedMotion\(\)/);
  for (const gate of ['AccountGate.web.tsx', 'AccountGate.tsx']) {
    const entry = source(gate);
    assert.match(entry, /<WelcomeScreen onDemo=\{\(\) => void enterDemo\(\)\}/, gate);
    assert.match(entry, /await prepareWorkspaceEntry\(\);[\s\S]*setMode\('guest'\)/, gate);
    assert.match(entry, /<WorkspaceGate prepared=\{prepared\}>/, gate);
    // Nothing about signing in loads until someone asks for a code.
    assert.doesNotMatch(entry, /^import .*privateAuth/m, gate);
    assert.equal(entry.match(/\{TESTING_NOTICE\}/g).length, 1, gate);
  }
});
