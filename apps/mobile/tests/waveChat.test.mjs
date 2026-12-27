import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = path => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

test('check-ins are read again when the local day changes', () => {
  const pending = source('features/actions/PendingCheckIns.tsx');
  assert.match(pending, /const day = useLocalDay\(\);\n  const key = `\$\{day\}:\$\{refreshKey\}`/);
  assert.equal(pending.match(/(?:useFocusedActionData\(listActions, |useToday\w+Actions\()key\)/g).length, 4);
});

test('Moodi reads freshly approved check-ins and shares Home’s guided openers', () => {
  assert.match(source('features/shell/MoodiScreen.tsx'), /<PendingCheckIns pending=\{pending\} \/>/);
  const tools = source('features/shell/useWaveTools.ts');
  assert.match(tools, /useFocusedActionData\(loadWaveCheckIns, `\$\{day\}:\$\{refreshKey\}`\)/);
  const loader = source('features/shell/loadWaveCheckIns.ts');
  assert.match(loader, /await listConfirmedActions\(\)/);
  assert.match(loader, /loadTodayMoodActions\(\{ reuseRecent: false \}/);
  for (const opener of ['useMoodCheckInOpener', 'useScheduledCheckInOpeners']) {
    assert.match(tools, new RegExp(`${opener}\\(`));
    assert.match(source('features/actions/TodayMoodActions.tsx') + source('features/actions/TodayActivityActions.tsx') +
      source('features/actions/TodayPracticeActions.tsx'), new RegExp(`${opener}\\(`));
  }
});

test('the chat leads to the consent step and never starts recording itself', () => {
  for (const file of ['MoodiSheet', 'WaveChat', 'WaveMenu', 'WaveMessages', 'WaveComposer']) {
    assert.doesNotMatch(source(`features/shell/${file}.tsx`), /startRecording|startDemoTranscript/, file);
  }
  assert.doesNotMatch(source('features/shell/useWaveTools.ts'), /startRecording|startDemoTranscript/);
  assert.doesNotMatch(source('features/shell/WaveMenu.tsx'), /Use a sample session|Waiting today/);
  assert.match(source('features/recordings/DemoTranscriptPicker.tsx'), /Use a sample transcript/);
  assert.match(source('features/shell/MoodiSheet.tsx'), /<RecordingConsentPrompt onDismiss=\{returnToChat\} \/>/);
});

test('a receipt is drawn only from what the server returned as saved', () => {
  const messages = source('features/shell/WaveMessages.tsx');
  assert.match(messages, /\{message\.receipt \? <Receipt receipt=\{message\.receipt\}/);
  assert.doesNotMatch(source('features/shell/waveConversation.ts'), /receipt: \{/);
});

test('the native text field keeps its parent when the panel appears, so the keyboard stays open', () => {
  // A shadow makes a native view a real parent, and both of these change theirs. `collapsable` keeps them real throughout.
  assert.match(source('features/shell/WaveChat.tsx'), /return <View collapsable=\{false\} pointerEvents=/);
  assert.match(source('features/shell/WaveComposer.tsx'), /return <View collapsable=\{false\} style=\{\[styles\.composer/);
});

test('Today keeps the same mood TodoRow while the opener still uses the pending reminder', () => {
  const row = source('features/actions/TodayMoodActions.tsx');
  assert.match(row, /<TodoRow key={action.id} kind="mood"/);
  assert.doesNotMatch(row, /MoodReminderCard|reminderFor|formatMoodOpening/);
  const opener = source('features/actions/useCheckInOpeners.ts');
  assert.match(opener, /await openMoodCheckIn\(\{ action, reminder \}, inChat\)/);
});
