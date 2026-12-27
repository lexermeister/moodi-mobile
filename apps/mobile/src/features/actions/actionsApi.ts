import type { ActionSchedule, ActionScheduleSettings } from './actionSchedule';
import {
  isRecord, isRecurringReminderCard, isRecurringReminderSettings, isReminderPreferences, isTodoReminderCard, isTodoReminderSettings, readPushDevice, readSessionReminder,
  type ActionReminder, type RecurringReminderRule, type ReminderCategory, type ReminderPreferences, type SessionReminderCard, type TodoReminderCard, type TodoReminderRule,
} from '../reminders/reminderTypes';
import { workspaceApiUrl, moodiFetch } from '../demo/workspaceSession';
import { actionReads, actionsWritten } from './actionReadCache';
import { isTodoAction, latestTodoOutcome, type TodoAction, type TodoActionSettings, type TodoOutcomeStatus } from './todoTypes';
import { isMoodReminder, type MoodReminder } from './moodReminderDomain';
import { isPracticeAction, isPracticeAttempt, type PracticeAction, type PracticeAttempt, type PracticeAttemptData, type PracticeSettings } from './practiceTypes';
import {
  isRatingAction,
  isMoodSchedulePreview,
  isRatingCandidateResolution,
  isRatingEntry,
  type RatingAction,
  type RatingCandidateResolution,
  type RatingCandidateReviewResult,
  type RatingEntry,
  type RatingEntryValues,
  type RecordRatingActionSettings,
  type MoodSchedulePreview,
  type MoodScheduleUpdate,
} from './actionTypes';
import { isActivityAction, isActivityAttempt, isActivitySuggestion,
  type ActivityAction, type ActivityAttempt, type ActivityAttemptData,
  type ActivitySettings, type ActivitySuggestion } from './activityTypes';

export class ActionsApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'ActionsApiError';
  }
}

export function isMissingRecordingForActionReview(error: unknown, recordingId: string) {
  return error instanceof ActionsApiError && error.status === 404 &&
    error.message === `Recording ${recordingId} was not found`;
}

function getApiUrl() {
  const workspaceUrl = workspaceApiUrl();
  if (workspaceUrl) return workspaceUrl;
  const value = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (!value) {
    throw new ActionsApiError(
      'The Moodi backend is not configured. Set EXPO_PUBLIC_API_URL and reload the app.',
    );
  }
  return value;
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new ActionsApiError('The Moodi backend returned an invalid response.');
  }
}

function errorMessage(body: string, fallback: string) {
  try {
    const payload = JSON.parse(body) as { detail?: unknown };
    return typeof payload.detail === 'string' ? payload.detail : fallback;
  } catch {
    return fallback;
  }
}

export async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await moodiFetch(`${getApiUrl()}${path}`, init);
  } catch {
    throw new ActionsApiError('Could not reach the Moodi backend.');
  }
  const body = await response.text();
  if (!response.ok) {
    throw new ActionsApiError(errorMessage(body, 'The Action request failed.'), response.status);
  }
  if (init?.method && !path.endsWith('/export')) actionsWritten(path);
  return body ? parseJson(body) : null;
}

export function invalidateActionReads() {
  actionReads.clear();
}

type ActionReadOptions = { reuseRecent?: boolean };
type Action = RatingAction | ActivityAction | PracticeAction | TodoAction;

export async function listActions(recordingId?: string, options?: ActionReadOptions): Promise<Action[]> {
  const query = new URLSearchParams({ include_todos: 'true' });
  if (recordingId) query.set('recording_id', recordingId);
  return readActions(`/actions?${query}`, options?.reuseRecent ?? true);
}

export function listConfirmedActions() {
  return readActions('/actions/confirmed', false);
}

function readActions(path: string, reuseRecent: boolean): Promise<Action[]> {
  return actionReads.read(path, async () => {
    const payload = await requestJson(path);
    if (
      !payload ||
      typeof payload !== 'object' ||
      !Array.isArray((payload as { actions?: unknown }).actions) ||
      !(payload as { actions: unknown[] }).actions.every(action =>
        isRatingAction(action) || isActivityAction(action) || isPracticeAction(action) || isTodoAction(action))
    ) {
      throw new ActionsApiError('The Moodi backend returned invalid Actions.');
    }
    return (payload as { actions: Action[] }).actions;
  }, reuseRecent);
}

export async function listRatingActions(recordingId?: string, options: ActionReadOptions = { reuseRecent: false }): Promise<RatingAction[]> {
  return (await listActions(recordingId, options)).filter(isRatingAction);
}

export async function listActivityActions(recordingId?: string): Promise<ActivityAction[]> {
  return (await listActions(recordingId)).filter(isActivityAction);
}

function todoCandidatePath(recordingId: string, candidateId: string) {
  return `/recordings/${encodeURIComponent(recordingId)}/action-candidates/${encodeURIComponent(candidateId)}`;
}

export async function getTodoCandidateResolution(recordingId: string, candidateId: string) {
  const payload = await requestJson(`${todoCandidatePath(recordingId, candidateId)}/resolution`);
  const result = payload as { status?: unknown; action?: unknown } | null;
  if (result?.status === 'activated' && isTodoAction(result.action)) {
    return { status: result.status, action: result.action } as const;
  }
  if ((result?.status === 'needs_setup' || result?.status === 'rejected') && result.action === null) {
    return { status: result.status, action: null } as const;
  }
  throw new ActionsApiError('The Moodi backend returned an invalid To-do review.');
}

export async function reviewTodoCandidate({ recordingId, candidateId, draftId, sourceVersion, settings, reminder, schedule }: {
  recordingId: string; candidateId: string; draftId: string; sourceVersion: string;
  settings: TodoActionSettings | null;
  reminder?: TodoReminderRule;
  schedule?: ActionSchedule;
}) {
  const payload = await requestJson(`${todoCandidatePath(recordingId, candidateId)}/review`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft_id: draftId, source_version: sourceVersion,
      disposition: settings ? 'activate' : 'reject', settings, reminder, schedule }),
  });
  const result = payload as { disposition?: unknown; action?: unknown } | null;
  if (result?.disposition === 'activated' && isTodoAction(result.action)) return result.action;
  if (result?.disposition === 'rejected' && result.action === null) return null;
  throw new ActionsApiError('The Moodi backend returned an invalid To-do review.');
}

export async function saveTodoOutcome(action: TodoAction, {
  outcome, date, occurrence, note, timeZone,
}: { outcome: TodoOutcomeStatus; date: string; occurrence: string | null; note: string; timeZone: string }): Promise<TodoAction> {
  const payload = await requestJson(`/actions/${encodeURIComponent(action.id)}/outcome`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      outcome, relevant_date: date, occurrence_date: occurrence, note: note.trim() ? note : null,
      time_zone: timeZone, expected_revision: action.revision,
      expected_outcome_id: latestTodoOutcome(action, occurrence)?.id ?? null,
    }),
  });
  if (!isTodoAction(payload) || latestTodoOutcome(payload, occurrence)?.outcome !== outcome) {
    throw new ActionsApiError('The Moodi backend returned an invalid To-do outcome.');
  }
  return payload;
}

export async function updateTodoDueDate(action: TodoAction, dueDate: string | null): Promise<TodoAction> {
  const payload = await requestJson(`/actions/${encodeURIComponent(action.id)}/due-date`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ due_date: dueDate, expected_revision: action.revision }),
  });
  if (!isTodoAction(payload)) throw new ActionsApiError('The Moodi backend returned an invalid To-do.');
  return payload;
}

export async function getActivityAction(actionId: string): Promise<ActivityAction> {
  const payload = await requestJson(`/actions/${encodeURIComponent(actionId)}`);
  if (!isActivityAction(payload)) throw new ActionsApiError('Invalid activity Action.');
  return payload;
}

export async function listActivitySuggestions(actionId: string): Promise<ActivitySuggestion[]> {
  const payload = await requestJson(`/actions/${encodeURIComponent(actionId)}/activity-suggestions`);
  if (!payload || typeof payload !== 'object' ||
    !Array.isArray((payload as { suggestions?: unknown }).suggestions) ||
    !(payload as { suggestions: unknown[] }).suggestions.every(isActivitySuggestion)) {
    throw new ActionsApiError('Invalid activity suggestions.');
  }
  return (payload as { suggestions: ActivitySuggestion[] }).suggestions;
}

export async function listActivityAttempts(actionId: string, options?: ActionReadOptions): Promise<ActivityAttempt[]> {
  const path = `/actions/${encodeURIComponent(actionId)}/activity-attempts`;
  return actionReads.read(path, async () => {
    const payload = await requestJson(path);
    if (!payload || typeof payload !== 'object' ||
      !Array.isArray((payload as { attempts?: unknown }).attempts) ||
      !(payload as { attempts: unknown[] }).attempts.every(isActivityAttempt)) {
      throw new ActionsApiError('Invalid activity history.');
    }
    return (payload as { attempts: ActivityAttempt[] }).attempts;
  }, options?.reuseRecent ?? false);
}

export async function saveActivityAttempt(actionId: string, attemptId: string,
  actionRevision: number, expectedRevision: number, data: ActivityAttemptData): Promise<ActivityAttempt> {
  const payload = await requestJson(
    `/actions/${encodeURIComponent(actionId)}/activity-attempts/${encodeURIComponent(attemptId)}`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, action_revision: actionRevision, expected_revision: expectedRevision }) },
  );
  if (!isActivityAttempt(payload)) throw new ActionsApiError('Invalid saved activity attempt.');
  return payload;
}

export async function reviewActivityCandidate({ recordingId, candidateId, draftId, sourceVersion,
  disposition, settings, reminder, schedule }: { recordingId: string; candidateId: string; draftId: string;
  sourceVersion: string; disposition: 'activate' | 'reject'; settings: ActivitySettings | null;
  reminder?: RecurringReminderRule;
  schedule?: ActionSchedule;
}): Promise<{ disposition: 'activated' | 'rejected'; action: ActivityAction | null }> {
  const payload = await requestJson(
    `/recordings/${encodeURIComponent(recordingId)}/action-candidates/${encodeURIComponent(candidateId)}/review`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draft_id: draftId, source_version: sourceVersion, disposition, settings, reminder, schedule }) },
  );
  if (!payload || typeof payload !== 'object') throw new ActionsApiError('Invalid activity review.');
  const review = payload as { disposition?: unknown; action?: unknown };
  if ((review.disposition !== 'activated' && review.disposition !== 'rejected') ||
    (review.action !== null && !isActivityAction(review.action))) {
    throw new ActionsApiError('The Moodi backend returned an invalid activity Action.');
  }
  return { disposition: review.disposition, action: review.action as ActivityAction | null };
}

export async function getActivityCandidateResolution(recordingId: string, candidateId: string) {
  const payload = await requestJson(
    `/recordings/${encodeURIComponent(recordingId)}/action-candidates/${encodeURIComponent(candidateId)}/resolution`,
  );
  if (!payload || typeof payload !== 'object') throw new ActionsApiError('Invalid activity resolution.');
  const result = payload as { status?: unknown; action?: unknown };
  if (!['needs_setup', 'activated', 'rejected'].includes(result.status as string) ||
    (result.action !== null && !isActivityAction(result.action))) {
    throw new ActionsApiError('The Moodi backend returned an invalid activity resolution.');
  }
  return { status: result.status as 'needs_setup' | 'activated' | 'rejected',
    action: result.action as ActivityAction | null };
}

export async function getRatingAction(actionId: string): Promise<RatingAction> {
  const payload = await requestJson(`/actions/${encodeURIComponent(actionId)}`);
  if (!isRatingAction(payload)) {
    throw new ActionsApiError('The Moodi backend returned an invalid Action.');
  }
  return payload;
}

export async function deleteRatingAction(actionId: string): Promise<void> {
  try {
    await requestJson(`/actions/${encodeURIComponent(actionId)}`, { method: 'DELETE' });
  } catch (error) {
    if (error instanceof ActionsApiError && error.status === 404) {
      actionReads.clear();
      return;
    }
    throw error;
  }
}

export async function reviewRatingCandidate({
  recordingId,
  candidateId,
  draftId,
  sourceVersion,
  disposition,
  settings,
  schedule,
}: {
  recordingId: string;
  candidateId: string;
  draftId: string;
  sourceVersion: string;
  disposition: 'activate' | 'reject';
  settings: RecordRatingActionSettings | null;
  schedule?: ActionSchedule;
}): Promise<RatingCandidateReviewResult> {
  const payload = await requestJson(
    `/recordings/${recordingId}/action-candidates/${candidateId}/review`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        draft_id: draftId,
        source_version: sourceVersion,
        disposition,
        settings,
        schedule,
      }),
    },
  );
  if (!payload || typeof payload !== 'object') {
    throw new ActionsApiError('The Moodi backend returned an invalid Action review.');
  }
  const responseDisposition = (payload as { disposition?: unknown }).disposition;
  const action = (payload as { action?: unknown }).action;
  if (
    (responseDisposition !== 'activated' &&
      responseDisposition !== 'linked_existing' &&
      responseDisposition !== 'rejected') ||
    (action !== null && !isRatingAction(action))
  ) {
    throw new ActionsApiError('The Moodi backend returned an invalid Action.');
  }
  return {
    disposition: responseDisposition,
    action: action as RatingAction | null,
  };
}

export async function getRatingCandidateResolution(
  recordingId: string,
  candidateId: string,
): Promise<RatingCandidateResolution> {
  const payload = await requestJson(
    `/recordings/${encodeURIComponent(recordingId)}/action-candidates/${encodeURIComponent(candidateId)}/resolution`,
  );
  if (!isRatingCandidateResolution(payload)) {
    throw new ActionsApiError('The Moodi backend returned an invalid Action resolution.');
  }
  return payload;
}

export type ActionReviewConfirmation = {
  recording_id: string;
  draft_id: string;
  source_version: string;
  status: 'confirmed';
  candidate_ids: string[];
  action_ids: string[];
  confirmed_at: string;
};

function isActionReviewConfirmation(value: unknown): value is ActionReviewConfirmation {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<ActionReviewConfirmation>;
  return typeof item.recording_id === 'string' && typeof item.draft_id === 'string' &&
    typeof item.source_version === 'string' && item.status === 'confirmed' &&
    Array.isArray(item.candidate_ids) && item.candidate_ids.every(id => typeof id === 'string') &&
    Array.isArray(item.action_ids) && item.action_ids.every(id => typeof id === 'string') &&
    typeof item.confirmed_at === 'string';
}

export async function getActionReviewConfirmation(recordingId: string, options?: ActionReadOptions): Promise<ActionReviewConfirmation | null> {
  const path = `/recordings/${encodeURIComponent(recordingId)}/actions/confirmation?include_todos=true`;
  return actionReads.read(path, async () => {
    let payload: unknown;
    try {
      payload = await requestJson(path);
    } catch (error) {
      if (error instanceof ActionsApiError && (error.status === 404 || error.status === 409)) return null;
      throw error;
    }
    if (!isActionReviewConfirmation(payload)) throw new ActionsApiError('The Moodi backend returned an invalid Action confirmation.');
    return payload;
  }, options?.reuseRecent ?? false);
}

export async function confirmActionReviews(
  recordingId: string, draftId: string, sourceVersion: string, options?: { confirmEmpty: true }
): Promise<ActionReviewConfirmation> {
  const payload = await requestJson(`/recordings/${encodeURIComponent(recordingId)}/actions/confirmation?include_todos=true`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft_id: draftId, source_version: sourceVersion, ...(options?.confirmEmpty ? { confirm_empty: true } : {}) }),
  });
  if (!isActionReviewConfirmation(payload)) throw new ActionsApiError('The Moodi backend returned an invalid Action confirmation.');
  return payload;
}

export async function getRatingCandidateReview(
  recordingId: string,
  candidateId: string,
): Promise<RatingCandidateReviewResult | null> {
  let payload: unknown;
  try {
    payload = await requestJson(
      `/recordings/${recordingId}/action-candidates/${candidateId}/review`,
    );
  } catch (error) {
    if (error instanceof ActionsApiError && error.status === 404) return null;
    throw error;
  }
  if (!payload || typeof payload !== 'object') {
    throw new ActionsApiError('The Moodi backend returned an invalid Action review.');
  }
  const disposition = (payload as { disposition?: unknown }).disposition;
  const action = (payload as { action?: unknown }).action;
  if (
    (disposition !== 'activated' &&
      disposition !== 'linked_existing' &&
      disposition !== 'rejected') ||
    (action !== null && !isRatingAction(action))
  ) {
    throw new ActionsApiError('The Moodi backend returned an invalid Action review.');
  }
  return {
    disposition: disposition as RatingCandidateReviewResult['disposition'],
    action: action as RatingAction | null,
  };
}

export async function openDailyMoodEntry(actionId: string): Promise<RatingEntry> {
  return requireRatingEntry(await requestJson(`/actions/${encodeURIComponent(actionId)}/entries/today`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', adaptive: true }),
  }));
}

export async function listMoodReminders(signal?: AbortSignal) {
  let payload: unknown;
  try {
    payload = await requestJson('/reminders/mood', { signal });
  } catch (error) {
    if (error instanceof ActionsApiError && error.status === 404) return { enabled: false, reminders: [] };
    throw error;
  }
  const feed = payload as { enabled?: unknown; reminders?: unknown } | null;
  if (!feed || typeof feed.enabled !== 'boolean' || !Array.isArray(feed.reminders) ||
      !feed.reminders.every(isMoodReminder)) {
    throw new ActionsApiError('The Moodi backend returned invalid reminders.');
  }
  return { enabled: feed.enabled, reminders: feed.reminders };
}

type SessionAppointment = { date: string; time: string; time_zone: string };
type SessionReminderSettings = { enabled: boolean; lead_hours: 1 | 24 | 48; appointment: SessionAppointment | null };

function requireSessionSettings(value: unknown): SessionReminderSettings {
  if (isRecord(value) && typeof value.enabled === 'boolean' &&
      (value.lead_hours === 1 || value.lead_hours === 24 || value.lead_hours === 48) &&
      (value.appointment === null || (isRecord(value.appointment) && typeof value.appointment.date === 'string' &&
        typeof value.appointment.time === 'string' && typeof value.appointment.time_zone === 'string'))) {
    return value as SessionReminderSettings;
  }
  throw new ActionsApiError('Could not read session reminder settings.');
}

export async function getSessionReminderSettings(signal?: AbortSignal) {
  return requireSessionSettings(await requestJson('/reminders/session/settings', { signal }));
}

export async function loadSessionAppointment() {
  try { return (await getSessionReminderSettings()).appointment; }
  catch (error) {
    if (error instanceof ActionsApiError && error.status === 404) return null;
    throw error;
  }
}

/** With `expected`, the server saves only while that is still its appointment, and answers 409 otherwise. */
export async function storeSessionAppointment(schedule: { date: string; time: string }, expected?: SessionAppointment | null) {
  try {
    const current = expected === undefined ? (await getSessionReminderSettings()).appointment : expected;
    const time_zone = current?.time_zone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
    await requestJson('/reminders/session/appointment', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: schedule.date, time: schedule.time, time_zone, expected }),
    });
    return true;
  } catch (error) {
    if (error instanceof ActionsApiError && error.status === 404) return false;
    throw error;
  }
}

export async function saveSessionReminderSettings(enabled: boolean, lead_hours: SessionReminderSettings['lead_hours']) {
  return requireSessionSettings(await requestJson('/reminders/session/settings', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled, lead_hours }),
  }));
}

export async function openSessionReminder(card: SessionReminderCard) {
  await requestJson(`/reminders/session/${encodeURIComponent(card.id)}/open`, { method: 'POST' });
}

export async function listReminders(signal?: AbortSignal) {
  try {
    const payload = await requestJson('/reminders', { signal });
    if (!isRecord(payload) || typeof payload.check_ins_available !== 'boolean' || !Array.isArray(payload.reminders)) {
      throw new ActionsApiError('The Moodi backend returned invalid reminders.');
    }
    const mood: MoodReminder[] = [];
    const actions: ActionReminder[] = [];
    for (const reminder of payload.reminders) {
      if (isRecord(reminder) && reminder.kind === 'check_in' && isMoodReminder(reminder.card)) {
        mood.push(reminder.card);
      } else if (isRecord(reminder) && reminder.kind === 'todo' && isTodoReminderCard(reminder.card)) {
        actions.push({ kind: 'todo', card: reminder.card });
      } else if (isRecord(reminder) && (reminder.kind === 'activity' || reminder.kind === 'practice') &&
          isRecurringReminderCard(reminder.card)) {
        actions.push({ kind: reminder.kind, card: reminder.card });
      }
    }
    return { feed: { enabled: payload.check_ins_available, reminders: mood }, actions, session: readSessionReminder(payload.session) };
  } catch (error) {
    if (!(error instanceof ActionsApiError) || error.status !== 404) throw error;
    return { feed: await listMoodReminders(signal), actions: [], session: undefined };
  }
}

export async function openTodoReminder(card: TodoReminderCard): Promise<TodoAction> {
  const payload = await requestJson(
    `/reminders/todo/${encodeURIComponent(card.action_id)}/${encodeURIComponent(card.id)}/open`,
    { method: 'POST' },
  );
  if (!isRecord(payload) || payload.kind !== 'todo' || !isTodoAction(payload.action) ||
      payload.action.id !== card.action_id || payload.action.completed_at) {
    throw new ActionsApiError('This To-do reminder is no longer available.');
  }
  return payload.action;
}

export async function openRecurringReminder(reminder: Exclude<ActionReminder, { kind: 'todo' }>) {
  const { kind, card } = reminder;
  const payload = await requestJson(
    `/reminders/${kind}/${encodeURIComponent(card.action_id)}/${encodeURIComponent(card.id)}/open`,
    { method: 'POST' },
  );
  if (!isRecord(payload) || payload.kind !== kind || !isRecurringReminderCard(payload.card) ||
      payload.card.id !== card.id || payload.card.action_id !== card.action_id) {
    throw new ActionsApiError('This action reminder is no longer available.');
  }
  return payload.card;
}

export type ActionReminderTarget = TodoAction | ActivityAction | PracticeAction;

export async function listActionReminderTargets(): Promise<ActionReminderTarget[]> {
  try {
    const value = await requestJson('/reminders/action-targets');
    if (!Array.isArray(value) || !value.every(item => isTodoAction(item) || isActivityAction(item) || isPracticeAction(item))) {
      throw new ActionsApiError('Could not load actions for reminder settings.');
    }
    return value;
  } catch (error) {
    if (!(error instanceof ActionsApiError) || error.status !== 404) throw error;
    return listTodoReminderTargets();
  }
}

function requireActionSchedule(value: unknown): ActionScheduleSettings {
  if (!isRecord(value) || !(isTodoAction(value.action) || isActivityAction(value.action) ||
    isPracticeAction(value.action) || isRatingAction(value.action)) ||
    typeof value.confirmed !== 'boolean' || typeof value.available !== 'boolean' ||
    typeof value.editable !== 'boolean' || typeof value.category_enabled !== 'boolean' ||
    typeof value.revision !== 'number') throw new ActionsApiError('Could not read the schedule.');
  return value as ActionScheduleSettings;
}

export async function getActionSchedule(actionId: string, signal?: AbortSignal) {
  return requireActionSchedule(await requestJson(`/actions/${encodeURIComponent(actionId)}/action-schedule`, { signal }));
}

export async function saveActionSchedule(actionId: string, schedule: ActionSchedule, revision: number) {
  const result = requireActionSchedule(await requestJson(`/actions/${encodeURIComponent(actionId)}/action-schedule`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ schedule, expected_revision: revision }),
  }));
  return result;
}

export async function getRecurringReminder(actionId: string, signal?: AbortSignal) {
  const value = await requestJson(`/actions/${encodeURIComponent(actionId)}/recurring-reminder`, { signal });
  if (!isRecurringReminderSettings(value)) throw new ActionsApiError('Could not load the reminder.');
  return value;
}

export async function saveRecurringReminder(actionId: string, rule: RecurringReminderRule, revision: number) {
  const value = await requestJson(`/actions/${encodeURIComponent(actionId)}/recurring-reminder`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rule, expected_revision: revision }),
  });
  if (!isRecurringReminderSettings(value)) throw new ActionsApiError('Could not save the reminder.');
  return value;
}

export async function getPushDevice(id: string, signal?: AbortSignal) {
  const device = readPushDevice(await requestJson(`/reminders/push/devices/${encodeURIComponent(id)}`, { signal }));
  if (!device) throw new ActionsApiError('Could not load iPhone push settings.');
  return device;
}

export async function setPushDetails(id: string, enabled: boolean) {
  const device = readPushDevice(await requestJson(`/reminders/push/devices/${encodeURIComponent(id)}/details`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
  }));
  if (!device) throw new ActionsApiError('Could not save iPhone push settings.');
  return device;
}

export async function registerPushDevice(id: string, token: string, renewOnly = false) {
  const suffix = renewOnly ? '/refresh' : '';
  await requestJson(`/reminders/push/devices/${encodeURIComponent(id)}${suffix}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
  });
}

export async function unregisterPushDevice(id: string) {
  await requestJson(`/reminders/push/devices/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function getReminderPreferences(signal?: AbortSignal): Promise<ReminderPreferences> {
  const value = await requestJson('/reminders/preferences', { signal });
  if (!isReminderPreferences(value)) throw new ActionsApiError('Could not load reminder settings.');
  return value;
}

export async function setReminderPreference(category: ReminderCategory, enabled: boolean): Promise<ReminderPreferences> {
  const value = await requestJson(`/reminders/preferences/${category}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled }),
  });
  if (!isReminderPreferences(value)) throw new ActionsApiError('Could not save reminder settings.');
  return value;
}

export async function listTodoReminderTargets(): Promise<TodoAction[]> {
  const value = await requestJson('/reminders/todos');
  if (!Array.isArray(value) || !value.every(isTodoAction)) {
    throw new ActionsApiError('Could not load To-dos for reminder settings.');
  }
  return value;
}

export async function getTodoReminder(actionId: string, signal?: AbortSignal) {
  const value = await requestJson(`/actions/${encodeURIComponent(actionId)}/todo-reminder`, { signal });
  if (!isTodoReminderSettings(value)) throw new ActionsApiError('Could not load the To-do reminder.');
  return value;
}

export async function saveTodoReminder(actionId: string, rule: TodoReminderRule, revision: number) {
  const value = await requestJson(`/actions/${encodeURIComponent(actionId)}/todo-reminder`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rule, expected_revision: revision }),
  });
  if (!isTodoReminderSettings(value)) throw new ActionsApiError('Could not save the To-do reminder.');
  return value;
}

export async function getMoodSchedule(actionId: string, signal?: AbortSignal): Promise<MoodSchedulePreview> {
  const result = await requestJson(`/actions/${encodeURIComponent(actionId)}/schedule`, { signal });
  if (!isMoodSchedulePreview(result)) throw new ActionsApiError('The Moodi backend returned an invalid schedule.');
  return result;
}

export async function updateMoodSchedule(actionId: string, update: MoodScheduleUpdate): Promise<MoodSchedulePreview> {
  const result = await requestJson(`/actions/${encodeURIComponent(actionId)}/schedule`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(update),
  });
  if (!isMoodSchedulePreview(result)) throw new ActionsApiError('The Moodi backend returned an invalid schedule.');
  return result;
}

export async function setMoodReminders(actionId: string, enabled: boolean, expectedRevision: number): Promise<RatingAction> {
  const action = await requestJson(`/actions/${encodeURIComponent(actionId)}/reminders`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ enabled, expected_revision: expectedRevision }),
  });
  if (!isRatingAction(action)) throw new ActionsApiError('The Moodi backend returned an invalid Action.');
  return action;
}

export async function openMoodReminder(reminder: MoodReminder): Promise<RatingEntry> {
  const entry = requireRatingEntry(await requestJson(
    `/reminders/mood/${encodeURIComponent(reminder.action_id)}/${encodeURIComponent(reminder.id)}/open`,
    { method: 'POST' },
  ));
  if (entry.id !== reminder.entry_id || entry.action_id !== reminder.action_id ||
      entry.values.relevant_date !== reminder.local_date || entry.status !== 'draft' ||
      entry.ai_preparation?.status !== 'ready') {
    throw new ActionsApiError('Could not open the prepared check-in.');
  }
  return entry;
}

export async function prepareMoodEntry(actionId: string, entryId: string, signal?: AbortSignal, retry = false): Promise<RatingEntry> {
  return requireRatingEntry(await requestJson(`/actions/${encodeURIComponent(actionId)}/entries/${encodeURIComponent(entryId)}/prepare`, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ retry }),
  }));
}

export async function prepareMoodReflection(
  actionId: string, entryId: string, expectedRevision: number, signal: AbortSignal, retry: boolean,
): Promise<RatingEntry> {
  return requireRatingEntry(await requestJson(`/actions/${encodeURIComponent(actionId)}/entries/${encodeURIComponent(entryId)}/reflect`, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ expected_revision: expectedRevision, retry }),
  }));
}

export async function prepareMoodSummary(
  actionId: string, entryId: string, expectedRevision: number, signal: AbortSignal, retry: boolean,
  checkSupportOnly = false,
): Promise<RatingEntry> {
  return requireRatingEntry(await requestJson(
    `/actions/${encodeURIComponent(actionId)}/entries/${encodeURIComponent(entryId)}/summary`, {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expected_revision: expectedRevision, retry, ...(checkSupportOnly ? { check_support_only: true } : {}) }),
    },
  ));
}

export async function listRatingEntries(actionId: string, options?: ActionReadOptions & { signal?: AbortSignal }): Promise<RatingEntry[]> {
  const path = `/actions/${actionId}/entries`;
  const load = async () => {
    const payload = await requestJson(path, { signal: options?.signal });
    if (
      !payload ||
      typeof payload !== 'object' ||
      !Array.isArray((payload as { entries?: unknown }).entries) ||
      !(payload as { entries: unknown[] }).entries.every(isRatingEntry)
    ) {
      throw new ActionsApiError('The Moodi backend returned invalid rating entries.');
    }
    return (payload as { entries: RatingEntry[] }).entries;
  };
  return options?.signal ? load() : actionReads.read(path, load, options?.reuseRecent ?? false);
}

function requireRatingEntry(value: unknown): RatingEntry {
  if (!isRatingEntry(value)) {
    throw new ActionsApiError('The Moodi backend returned an invalid rating entry.');
  }
  return value;
}

export async function saveRatingEntryDraft({
  actionId,
  entryId,
  values,
  expectedRevision,
  signal,
}: {
  actionId: string;
  entryId: string;
  values: RatingEntryValues;
  expectedRevision: number | null;
  signal?: AbortSignal;
}): Promise<RatingEntry> {
  return requireRatingEntry(
    await requestJson(`/actions/${actionId}/entries/${entryId}/draft`, {
      method: 'PUT',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values, expected_revision: expectedRevision }),
    }),
  );
}

export async function confirmRatingEntry({
  actionId,
  entryId,
  values,
  expectedRevision,
}: {
  actionId: string;
  entryId: string;
  values: RatingEntryValues;
  expectedRevision: number | null;
}): Promise<RatingEntry> {
  return requireRatingEntry(
    await requestJson(`/actions/${actionId}/entries/${entryId}/confirm`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values,
        expected_revision: expectedRevision,
        idempotency_key: `confirm-${entryId}`,
      }),
    }),
  );
}

export async function amendRatingEntry({
  actionId,
  entryId,
  values,
  expectedRevision,
}: {
  actionId: string;
  entryId: string;
  values: RatingEntryValues;
  expectedRevision: number;
}): Promise<RatingEntry> {
  return requireRatingEntry(
    await requestJson(`/actions/${actionId}/entries/${entryId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values, expected_revision: expectedRevision }),
    }),
  );
}

export async function deleteRatingEntry(actionId: string, entryId: string): Promise<void> {
  await requestJson(
    `/actions/${encodeURIComponent(actionId)}/entries/${encodeURIComponent(entryId)}`,
    { method: 'DELETE' },
  );
}

export async function exportRatingEntries(actionId: string, entryIds: string[]): Promise<unknown> {
  return requestJson(`/actions/${actionId}/entries/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entry_ids: entryIds }),
  });
}

export async function reviewPracticeCandidate({ recordingId, candidateId, draftId, sourceVersion,
  disposition, settings, reminder, schedule }: { recordingId: string; candidateId: string; draftId: string;
  sourceVersion: string; disposition: 'activate' | 'reject'; settings: PracticeSettings | null;
  reminder?: RecurringReminderRule;
  schedule?: ActionSchedule;
}): Promise<{ disposition: 'activated' | 'rejected'; action: PracticeAction | null }> {
  const payload = await requestJson(
    `/recordings/${encodeURIComponent(recordingId)}/action-candidates/${encodeURIComponent(candidateId)}/review`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draft_id: draftId, source_version: sourceVersion, disposition, settings, reminder, schedule }) },
  );
  if (!payload || typeof payload !== 'object') throw new ActionsApiError('Invalid practice review.');
  const review = payload as { disposition?: unknown; action?: unknown };
  if ((review.disposition !== 'activated' && review.disposition !== 'rejected') ||
    (review.action !== null && !isPracticeAction(review.action))) {
    throw new ActionsApiError('The Moodi backend returned an invalid practice Action.');
  }
  return { disposition: review.disposition, action: review.action as PracticeAction | null };
}

export async function getPracticeCandidateResolution(recordingId: string, candidateId: string) {
  const payload = await requestJson(
    `/recordings/${encodeURIComponent(recordingId)}/action-candidates/${encodeURIComponent(candidateId)}/resolution`,
  );
  if (!payload || typeof payload !== 'object') throw new ActionsApiError('Invalid practice resolution.');
  const result = payload as { status?: unknown; action?: unknown };
  if (!['needs_setup', 'activated', 'rejected'].includes(result.status as string) ||
    (result.action !== null && !isPracticeAction(result.action))) {
    throw new ActionsApiError('The Moodi backend returned an invalid practice resolution.');
  }
  return { status: result.status as 'needs_setup' | 'activated' | 'rejected',
    action: result.action as PracticeAction | null };
}

export async function listPracticeActions(): Promise<PracticeAction[]> {
  return (await listActions()).filter(isPracticeAction);
}
export async function getPracticeAction(actionId: string): Promise<PracticeAction> {
  const payload = await requestJson(`/actions/${encodeURIComponent(actionId)}`);
  if (!isPracticeAction(payload)) throw new ActionsApiError('Invalid practice Action.');
  return payload;
}
export async function listPracticeAttempts(actionId: string, options?: ActionReadOptions): Promise<PracticeAttempt[]> {
  const path = `/actions/${encodeURIComponent(actionId)}/practice-attempts`;
  return actionReads.read(path, async () => {
    const payload = await requestJson(path);
    if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { attempts?: unknown }).attempts) ||
      !(payload as { attempts: unknown[] }).attempts.every(isPracticeAttempt)) throw new ActionsApiError('Invalid practice history.');
    return (payload as { attempts: PracticeAttempt[] }).attempts;
  }, options?.reuseRecent ?? false);
}
export async function savePracticeAttempt(actionId: string, attemptId: string,
  actionRevision: number, expectedRevision: number, data: PracticeAttemptData): Promise<PracticeAttempt> {
  const payload = await requestJson(`/actions/${encodeURIComponent(actionId)}/practice-attempts/${encodeURIComponent(attemptId)}`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, action_revision: actionRevision, expected_revision: expectedRevision }) });
  if (!isPracticeAttempt(payload)) throw new ActionsApiError('Invalid saved practice.');
  return payload;
}
