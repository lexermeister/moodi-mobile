import { workspaceApiUrl, moodiFetch } from '../demo/workspaceSession';
import { actionReads } from './actionReadCache';
import { isTodoAction, type TodoAction, type TodoActionSettings } from './todoTypes';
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

class ActionsApiError extends Error {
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

async function requestJson(path: string, init?: RequestInit): Promise<unknown> {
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
  if (init?.method && !path.endsWith('/export')) actionReads.clear();
  return body ? parseJson(body) : null;
}

type ActionReadOptions = { reuseRecent?: boolean };
type Action = RatingAction | ActivityAction | PracticeAction | TodoAction;

export async function listActions(recordingId?: string, options?: ActionReadOptions): Promise<Action[]> {
  const query = new URLSearchParams({ include_todos: 'true' });
  if (recordingId) query.set('recording_id', recordingId);
  const path = `/actions?${query}`;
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
  }, options?.reuseRecent ?? true);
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

export async function reviewTodoCandidate({ recordingId, candidateId, draftId, sourceVersion, settings }: {
  recordingId: string; candidateId: string; draftId: string; sourceVersion: string;
  settings: TodoActionSettings | null;
}) {
  const payload = await requestJson(`${todoCandidatePath(recordingId, candidateId)}/review`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ draft_id: draftId, source_version: sourceVersion,
      disposition: settings ? 'activate' : 'reject', settings }),
  });
  const result = payload as { disposition?: unknown; action?: unknown } | null;
  if (result?.disposition === 'activated' && isTodoAction(result.action)) return result.action;
  if (result?.disposition === 'rejected' && result.action === null) return null;
  throw new ActionsApiError('The Moodi backend returned an invalid To-do review.');
}

export async function completeTodo(actionId: string): Promise<TodoAction> {
  const payload = await requestJson(`/actions/${encodeURIComponent(actionId)}/completion`, { method: 'PUT' });
  if (!isTodoAction(payload) || !payload.completed_at) {
    throw new ActionsApiError('The Moodi backend returned an invalid To-do completion.');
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
  disposition, settings }: { recordingId: string; candidateId: string; draftId: string;
  sourceVersion: string; disposition: 'activate' | 'reject'; settings: ActivitySettings | null;
}): Promise<{ disposition: 'activated' | 'rejected'; action: ActivityAction | null }> {
  const payload = await requestJson(
    `/recordings/${encodeURIComponent(recordingId)}/action-candidates/${encodeURIComponent(candidateId)}/review`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draft_id: draftId, source_version: sourceVersion, disposition, settings }) },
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
}: {
  recordingId: string;
  candidateId: string;
  draftId: string;
  sourceVersion: string;
  disposition: 'activate' | 'reject';
  settings: RecordRatingActionSettings | null;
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
): Promise<RatingEntry> {
  return requireRatingEntry(await requestJson(
    `/actions/${encodeURIComponent(actionId)}/entries/${encodeURIComponent(entryId)}/summary`, {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expected_revision: expectedRevision, retry }),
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
  disposition, settings }: { recordingId: string; candidateId: string; draftId: string;
  sourceVersion: string; disposition: 'activate' | 'reject'; settings: PracticeSettings | null;
}): Promise<{ disposition: 'activated' | 'rejected'; action: PracticeAction | null }> {
  const payload = await requestJson(
    `/recordings/${encodeURIComponent(recordingId)}/action-candidates/${encodeURIComponent(candidateId)}/review`,
    { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ draft_id: draftId, source_version: sourceVersion, disposition, settings }) },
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
