import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';

const api = `data:text/javascript,${encodeURIComponent(`
  export const backend = { feed: { enabled: true, reminders: [] }, actions: [], entries: {}, reads: [] };
  export async function listMoodReminders() { return backend.feed; }
  export async function getRatingAction(id) { return backend.actions.find(action => action.id === id); }
  export async function listRatingActions(_, options) { backend.reads.push(options); return backend.actions; }
  export async function listRatingEntries(id, options) { backend.reads.push(options); return backend.entries[id] ?? []; }
`)}`;
registerHooks({ resolve(specifier, context, next) {
  if (specifier.endsWith('/actionsApi') || specifier === './actionsApi') return next(api, context);
  if (specifier.startsWith('.') && context.parentURL) {
    const candidate = new URL(specifier + '.ts', context.parentURL);
    if (existsSync(candidate)) return next(candidate.href, context);
  }
  return next(specifier, context);
} });

const { backend } = await import(api);
const { loadReminderCheckIn } = await import('../src/features/reminders/loadReminderCheckIn.ts');
const day = new Date().toISOString().slice(0, 10);
const action = { id: 'active-mood', state: 'active', reminders_enabled: false,
  settings: { cadence: 'daily', preferred_time_zone: 'UTC', duration_kind: 'ongoing', configuration: { input_kind: 'numeric_0_10' } } };
const reminder = { id: 'ready-occurrence', action_id: action.id, local_date: day, time_zone: 'UTC' };

test('test banner opens an eligible real check-in even when scheduled reminders are off', async () => {
  backend.actions = [action];
  backend.entries = {};
  backend.feed = { enabled: true, reminders: [] };
  backend.reads = [];
  const checkIn = await loadReminderCheckIn(undefined, true);
  assert.equal(checkIn.action, action);
  assert.equal(checkIn.reminder, undefined);
  assert.deepEqual(backend.reads, [{ reuseRecent: false }, { reuseRecent: false }]);
});

test('a ready reminder arriving just before the test is opened takes priority', async () => {
  backend.actions = [action];
  backend.feed = { enabled: true, reminders: [reminder] };
  backend.reads = [];
  assert.deepEqual(await loadReminderCheckIn(undefined, true), { action, reminder });
  assert.deepEqual(backend.reads, []);
});

test('a scheduled banner never starts a different check-in after its occurrence expires', async () => {
  backend.actions = [action];
  backend.feed = { enabled: true, reminders: [] };
  backend.reads = [];
  assert.equal(await loadReminderCheckIn(reminder, false), undefined);
  assert.deepEqual(backend.reads, []);
});

test('test banner does not open completed, paused, or future actions', async () => {
  backend.feed = { enabled: true, reminders: [] };
  backend.actions = [action, { ...action, id: 'paused', state: 'paused' },
    { ...action, id: 'future', settings: { ...action.settings, start_date: '2999-01-01' } }];
  backend.entries = { [action.id]: [{ status: 'confirmed', values: { relevant_date: day } }] };
  assert.equal(await loadReminderCheckIn(undefined, true), undefined);
});
