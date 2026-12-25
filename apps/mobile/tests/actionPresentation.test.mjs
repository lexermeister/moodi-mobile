import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { activityDetails, activityTitle, agreedRhythm, practiceDetails } from '../src/features/actions/actionPresentation.ts';
import { practiceEntryTitle } from '../src/features/actions/practiceFlowDomain.ts';

const source = path => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('an activity is named by what was agreed, with one shared fallback', () => {
  assert.equal(activityTitle({ agreed_activity: 'take a five-minute walk' }), 'Take a five-minute walk');
  for (const agreed_activity of [null, '', '  ']) {
    assert.equal(activityTitle({ agreed_activity }), 'Do an enjoyable or meaningful activity');
  }
});

test('agreed facts read as words and leave out what was never agreed', () => {
  assert.equal(agreedRhythm({ frequency: 'once daily', timing: 'after breakfast' }), 'Once daily · After breakfast');
  assert.equal(agreedRhythm({ frequency: null, timing: ' ' }), '');
  assert.deepEqual(activityDetails({ frequency: 'once', timing: null, reference_period: null }), [['Frequency', 'Once']]);
  assert.deepEqual(practiceDetails({ technique: null, duration_minutes: 2, repetitions: null,
    limits: 'stop if it feels uncomfortable', frequency: null, timing: null }),
  [['Duration', '2 min'], ['Limits', 'Stop if it feels uncomfortable']]);
});

test('Journey names the practice that was agreed instead of calling everything breathing', () => {
  assert.equal(practiceEntryTitle({ exact_task: 'Two minutes of comfortable breathing', technique: null }), 'Breathing practice');
  assert.equal(practiceEntryTitle({ exact_task: 'Relax your shoulders before bed', technique: 'Muscle relaxation' }), 'Relaxation practice');
  assert.equal(practiceEntryTitle(undefined), 'Relaxation or breathing practice');
});

test('internal transcript ids stay out of the patient’s check-ins and action reviews', () => {
  for (const file of ['ActivityActionFlow', 'PracticeActionFlow', 'GuidedActionUI', 'ActivitySetupCard', 'PracticeSetupCard', 'TodoSetupCard', 'RecordMoodSetupCard']) {
    // A React key may use them. Nothing on screen may.
    const shown = source(`features/actions/${file}.tsx`).replace(/key=\{`[^`]*`\}/g, '');
    assert.doesNotMatch(shown, /source_ids\.join/, file);
  }
});

test('Home is not caught up while the latest session is unfinished', () => {
  const home = source('features/shell/MoodiScreen.tsx');
  assert.match(home, /const caughtUp = [^;]*sessionSettled/);
  assert.match(home, /stage !== 'Processing' && stage !== 'Needs retry'/);
});

test('the agent’s sheets are sized by their content and can always shrink to the space above the keyboard', () => {
  const panel = source('features/shell/MoodiSheet.tsx');
  assert.match(panel, /guidedPanel: \{ flexShrink: 1, minHeight: 0,/);
  assert.doesNotMatch(panel, /DialogHeights|height: \d{3}/);
  assert.match(source('features/actions/GuidedActionUI.tsx'), /sheet: \{ flexShrink: 1, minHeight: 0 \}/);
});
