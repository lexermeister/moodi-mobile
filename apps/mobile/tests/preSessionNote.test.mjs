import assert from 'node:assert/strict';
import test from 'node:test';
import {
  clearPreSessionNote, loadPreSessionNote, savePreSessionNote,
} from '../src/features/journey/preSessionNoteStorage.web.ts';

test('the optional note survives reopening and is scoped to the current session', async t => {
  const values = new Map();
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: key => values.delete(key),
    },
  });
  t.after(() => {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  });

  await savePreSessionNote('previous-session', 'I want to ask about work.');
  assert.equal(await loadPreSessionNote('previous-session'), 'I want to ask about work.');
  assert.equal(await loadPreSessionNote('new-session'), '');
  await clearPreSessionNote();
  assert.equal(await loadPreSessionNote('previous-session'), '');
});
