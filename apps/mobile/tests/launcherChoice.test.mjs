import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { offersCheckIns } from '../src/features/shell/launcherChoice.ts';

const source = path => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');
const tap = state => offersCheckIns({ waiting: 0, loading: false, sessionStarting: false, ...state });

test('Moodi offers waiting check-ins, and recording when nothing is waiting', () => {
  assert.equal(tap({ waiting: 1 }), true);
  assert.equal(tap({ waiting: 4 }), true);
  assert.equal(tap({}), false);
});

test('a session that is starting comes before any check-in', () => {
  assert.equal(tap({ waiting: 4, sessionStarting: true }), false);
  assert.equal(tap({ loading: true, sessionStarting: true }), false);
});

test('the first load waits for the list instead of swapping it in later', () => {
  assert.equal(tap({ loading: true }), true);
});

test('check-ins are read again when the local day changes', () => {
  const pending = source('features/actions/PendingCheckIns.tsx');
  assert.match(pending, /const key = `\$\{useLocalDay\(\)\}:\$\{refreshKey\}`/);
  assert.equal(pending.match(/(?:useFocusedActionData\(listActions, |useToday\w+Actions\()key\)/g).length, 4);
});

test('the sheet lists the same check-ins as Home and never starts recording itself', () => {
  const sheet = source('features/shell/MoodiSheet.tsx');
  assert.match(source('features/shell/MoodiScreen.tsx'), /<PendingCheckIns pending=\{pending\} \/>/);
  assert.match(sheet, /<PendingCheckIns agent pending=\{pending\} \/>/);
  assert.match(sheet, /label="Record a session" onPress=\{\(\) => setRecordingRequested\(true\)\}/);
  assert.doesNotMatch(sheet, /startRecording/);
});
