import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { theme, dockLayout } from '../src/ui/theme.ts';

test('reading roles stay ordered and functional text has room to scale', () => {
  const { page, detail, section, card, body, secondary, caption } = theme.type;
  const sizes = [page, detail, section, card, body, secondary, caption].map(role => role.fontSize);
  assert.deepEqual(sizes, sizes.toSorted((a, b) => b - a));
  assert.ok(caption.fontSize >= 13 && body.fontSize >= 16 && body.lineHeight >= body.fontSize * 1.4);
  for (const role of Object.values(theme.type)) assert.ok(role.lineHeight > role.fontSize);
});

test('the dock reserves a launcher lane, safe area and three reachable tabs', () => {
  for (const scale of [1, 1.3, 2]) {
    const dock = dockLayout(scale);
    assert.ok(dock.height - 2 * dock.padding >= 44);
    assert.ok((320 - dock.inset - dock.trailing - 2 * dock.padding) / 3 >= 44);
    assert.ok(dock.trailing >= dock.inset + theme.control.launcher + 8);
    assert.equal(dock.launcherBottom + theme.control.launcher / 2, dock.bottom + dock.height / 2);
    assert.ok(dock.height >= theme.type.caption.lineHeight * scale + 22 + 2 * dock.padding);
  }
});

test('text on both reading and agent surfaces meets WCAG AA contrast', () => {
  const colors = theme.colors;
  const luminance = hex => hex.match(/[0-9a-f]{2}/gi).reduce((total, pair, i) => {
    const c = parseInt(pair, 16) / 255;
    return total + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
  for (const [ink, surface] of [
    ['muted', 'background'], ['accent', 'soft'], ['error', 'surface'], ['ink', 'lavender'],
    ['panelText', 'panel'], ['panelMuted', 'panelSurface'], ['panelInk', 'panelAccent'],
    ['panelSuccess', 'panelSurface'], ['panelSuccess', 'panelSuccessSurface'], ['panelText', 'panelSelected'], ['panelMuted', 'panelSelected'], ['error', 'errorSurface'], ['panelAccent', 'panel'],
    ['demo', 'panel'], ['success', 'successSurface'], ['accent', 'background'], ['ink', 'panelAccent'],
  ]) {
    const [low, high] = [ink, surface].map(key => luminance(colors[key])).sort((a, b) => a - b);
    assert.ok((high + 0.05) / (low + 0.05) >= 4.5, ink + ' on ' + surface);
  }
});

test('overlay leaves the last control clear and moves entirely offscreen on open', () => {
  for (const inset of [0, 34]) for (const scale of [1, 1.3, 2]) {
    const dock = dockLayout(scale, inset);
    assert.equal(dock.bottom, 12 + inset);
    assert.ok(dock.clearance >= dock.bottom + dock.height + theme.spacing.medium);
    assert.ok(dock.hideDistance > dock.height + dock.bottom);
    for (const width of [296, 366, 378, 384]) {
      const center = width - theme.control.launcher / 2 + dock.launcherShift(width);
      assert.equal(center, width / 2);
    }
  }
});

const source = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');

test('reachable check-ins use shared footer controls and multi-step navigation', () => {
  for (const page of ['MoodEntryWizard', 'MoodReflectionStep', 'ActivityActionFlow', 'PracticeActionFlow', 'TodoCheckIn']) {
    const screen = source(`features/actions/${page}.tsx`);
    assert.match(screen, /<GuidedActionFooter\b/, page);
  }
  for (const page of ['MoodEntryWizard', 'ActivityActionFlow', 'PracticeActionFlow']) {
    assert.match(source(`features/actions/${page}.tsx`), /<GuidedActionNavigation\b/, page);
  }
});

test('session and reminder controls use the shared light and compact field styles', () => {
  assert.match(source('features/journey/SessionDateTimeFields.tsx'), /fieldStyles\.control/);
  assert.match(source('features/journey/SessionDateTimeFields.web.tsx'), /webFieldControl/);
  assert.match(source('features/actions/MoodTimeField.tsx'), /fieldStyles\.control/);
  assert.match(source('features/actions/MoodTimeField.web.tsx'), /webFieldControl/);
  const schedule = source('features/actions/ActionScheduleCard.tsx');
  assert.match(schedule, /<SchedulePickerRow\b/);
  assert.doesNotMatch(schedule, /row\('date'|row\('time'/, 'No intermediate reveal step before the picker');
  const native = source('features/actions/SchedulePickerRow.tsx');
  const web = source('features/actions/SchedulePickerRow.web.tsx');
  assert.match(native, /DateTimePickerAndroid\.open/);
  assert.match(native, /localCalendarDate\(value\) : appNow\(\)/, 'An unset date starts on the demo-aware current day');
  assert.match(native, /value && !required/, 'Only optional values expose Clear');
  assert.match(native, /<DateTimePicker\b/);
  assert.match(web, /<input aria-label=\{inputLabel\} type=\{kind\}/);
  assert.match(web, /inset: 0, width: '100%', height: '100%'/);
  assert.match(web, /value && !required/);
  assert.match(schedule, /dateRequired = timeRequired \|\| value.repeat !== null/);
  assert.doesNotMatch(schedule, /<TextInput\b/, 'The card delegates all date and time fields to the shared controls');
});
