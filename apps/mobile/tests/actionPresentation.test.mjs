import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { activityDetails, activityTitle, agreedRhythm, agreedScheduleDetails, practiceDetails, taskLines } from '../src/features/actions/actionPresentation.ts';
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

test('a review page links to the transcript from its header, and a card without that page keeps its own source', () => {
  for (const card of ['Activity', 'Practice', 'RecordMood', 'Todo']) {
    const shown = source(`features/actions/${card}SetupCard.tsx`);
    assert.match(shown, /!layout \? <Pressable [^>]*onPress=\{onViewSource\}|sourceLink = layout \? undefined : onViewSource/, card);
  }
  assert.match(source('features/journey/JourneySummary.tsx'), /onViewSource: hasTranscript \? viewSource : undefined/);
});

test('Android Back closes a schedule opened from the session review before anything under it', () => {
  assert.match(source('features/journey/JourneySummary.tsx'),
    /Platform\.OS !== 'android' \|\| !focused [^\n]+\n\s+const subscription = BackHandler/);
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

test('a short task shows its labelled points as separate bullets', () => {
  assert.deepEqual(taskLines('Ask one question at the team sync.\n\n• Before: Note your prediction.\n' +
    "• If it doesn't come up: Write “No opportunity.”"), [
    { bullet: false, label: null, text: 'Ask one question at the team sync.' },
    { bullet: true, label: 'Before', text: 'Note your prediction.' },
    { bullet: true, label: "If it doesn't come up", text: 'Write “No opportunity.”' },
  ]);
});

test('older and edited tasks keep every word in the order it was written', () => {
  const older = 'If an email arrives, reply once. Note: skip urgent ones.';
  assert.deepEqual(taskLines(older), [{ bullet: false, label: null, text: older }]);
  assert.deepEqual(taskLines(' Call Sam \r\n- at 10:30\n• see https://example.com\n•\nThen rest. '), [
    { bullet: false, label: null, text: 'Call Sam' },
    { bullet: true, label: null, text: 'at 10:30' },
    { bullet: true, label: null, text: 'see https://example.com' },
    { bullet: false, label: null, text: 'Then rest.' },
  ]);
});

test('the review card and the check-in share the same task layout', () => {
  for (const file of ['TodoSetupCard.tsx', 'TodoCheckIn.tsx']) {
    assert.match(source(`features/actions/${file}`), /<AgreedTask\b[^>]*task=\{description\}/);
  }
});

test('unmapped therapeutic timing remains visible without duplicating exact schedule details', () => {
  const schedule = { date: '2027-01-06', time: '08:30', repeat: null };
  assert.deepEqual(agreedScheduleDetails({ exact_task: 'Practice breathing', timing: 'Before opening the inbox', frequency: 'Next three work mornings' }, schedule),
    [['Agreed frequency', 'Next three work mornings'], ['Agreed timing', 'Before opening the inbox']]);
  assert.deepEqual(agreedScheduleDetails({ exact_task: 'Practice breathing', timing: '8:30am', frequency: 'once' }, schedule), []);
  assert.deepEqual(agreedScheduleDetails({ exact_task: 'Practice breathing before opening the inbox', timing: 'Before opening the inbox' }, schedule), []);
});
