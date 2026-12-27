import { workspaceApiUrl, moodiFetch } from '../demo/workspaceSession';
import type { DemoTranscriptCase } from './demoTranscripts';
import { resetActionReads } from '../actions/actionReadCache';
import { isPreSessionBrief, type BriefEdits, type PreSessionBrief } from '../journey/preSessionBrief';
import { deleteRecordingRequest } from './deleteRecordingApi';
import { restartDemoRequest } from './demoResetApi';
import { AudioUploadError, SavedAudioUnavailableError } from './audioUploadError';
import { noSpeechDetail } from './recordingRecovery';
import { reminderDeviceZone } from '../reminders/actionReminderRules';
import { uploadAudioFile } from './uploadAudioFile';

import {
  isSessionInsightsResponse,
  type SessionInsightsResponse,
} from './sessionInsightsTypes';
import {
  isSessionInsightsReviewResponse,
  type SessionInsightsReviewRequest,
  type SessionInsightsReviewResponse,
} from './sessionInsightsReviewTypes';
import { isTranscriptTurn, type TranscriptTurn } from './transcriptionTypes';

const UPLOAD_TIMEOUT_MS = 120_000;
const TRANSCRIPTION_TIMEOUT_MS = 300_000;
const INSIGHTS_TIMEOUT_MS = 180_000;
const INSIGHTS_REVIEW_TIMEOUT_MS = 60_000;

type UploadRecordingResponse = {
  id: string;
  filename: string;
  size_bytes: number;
  status: 'saved';
};

export type TranscriptionResponse = {
  recording_id: string;
  text: string;
  turns: TranscriptTurn[];
  languages: { code: string }[];
  model: string;
  role_model: string | null;
  role_prompt_version: string | null;
  status: 'completed';
  completed_at: string;
};

export class MoodiApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'MoodiApiError';
  }
}

export class RecordingUploadRejectedError extends MoodiApiError {}

export class NoSpeechResultError extends MoodiApiError {}

export class UploadedRecordingMissingError extends MoodiApiError {}

export class UploadedTranscriptMissingError extends MoodiApiError {}

function getApiUrl() {
  const workspaceUrl = workspaceApiUrl();
  if (workspaceUrl) return workspaceUrl;
  const value = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (!value) {
    throw new MoodiApiError(
      'The Moodi backend is not configured. Set EXPO_PUBLIC_API_URL and reload the app.',
    );
  }
  return value;
}

function parseJson(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    throw new MoodiApiError('The Moodi backend returned an invalid response.');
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

function isUploadResponse(value: unknown): value is UploadRecordingResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const response = value as Partial<UploadRecordingResponse>;
  return (
    typeof response.id === 'string' &&
    typeof response.filename === 'string' &&
    typeof response.size_bytes === 'number' &&
    response.status === 'saved'
  );
}

export function deleteBackendRecording(id: string): Promise<void> {
  return deleteRecordingRequest(getApiUrl(), id, moodiFetch);
}

export async function restartDemoBackend(): Promise<void> {
  await restartDemoRequest(getApiUrl(), moodiFetch);
  resetActionReads();
}

function isTranscriptionResponse(value: unknown): value is TranscriptionResponse {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const response = value as Partial<TranscriptionResponse>;
  return (
    typeof response.recording_id === 'string' &&
    typeof response.text === 'string' &&
    Array.isArray(response.turns) &&
    response.turns.every(isTranscriptTurn) &&
    Array.isArray(response.languages) &&
    response.languages.every(
      (language) =>
        Boolean(language) &&
        typeof language === 'object' &&
        typeof (language as { code?: unknown }).code === 'string',
    ) &&
    typeof response.model === 'string' &&
    (response.role_model === null || typeof response.role_model === 'string') &&
    (response.role_prompt_version === null ||
      typeof response.role_prompt_version === 'string') &&
    response.status === 'completed' &&
    typeof response.completed_at === 'string'
  );
}

export async function uploadRecording(uri: string, details?: { sessionDate: string; durationMs: number }): Promise<UploadRecordingResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);

  try {
    const result = await uploadAudioFile(uri, `${getApiUrl()}/recordings`, controller.signal, details);

    if (result.status < 200 || result.status >= 300) {
      const UploadError = [400, 409, 413, 415, 422].includes(result.status) ? RecordingUploadRejectedError : MoodiApiError;
      throw new UploadError(
        errorMessage(result.body, 'The recording could not be uploaded.'),
        result.status,
      );
    }

    const payload = parseJson(result.body);
    if (!isUploadResponse(payload)) {
      throw new MoodiApiError('The Moodi backend returned an invalid upload response.');
    }
    return payload;
  } catch (error) {
    if (error instanceof SavedAudioUnavailableError) throw error;
    if (error instanceof AudioUploadError) throw new RecordingUploadRejectedError(error.message);
    if (error instanceof MoodiApiError) {
      throw error;
    }
    if (controller.signal.aborted) {
      throw new MoodiApiError('The recording upload timed out.');
    }
    throw new MoodiApiError('Could not reach the Moodi backend.');
  } finally {
    clearTimeout(timeout);
  }
}

export async function transcribeRecording(recordingId: string): Promise<TranscriptionResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TRANSCRIPTION_TIMEOUT_MS);

  try {
    const response = await moodiFetch(`${getApiUrl()}/recordings/${recordingId}/transcription`, {
      method: 'POST',
      signal: controller.signal,
    });
    const body = await response.text();

    if (!response.ok) {
      const message = errorMessage(body, 'The recording could not be transcribed.');
      if (response.status === 422 && message === noSpeechDetail) {
        throw new NoSpeechResultError(message, response.status);
      }
      if (response.status === 404 && message === `Recording ${recordingId} was not found`) {
        throw new UploadedRecordingMissingError(message, response.status);
      }
      if (response.status === 413 || response.status === 415) {
        throw new RecordingUploadRejectedError(message, response.status);
      }
      throw new MoodiApiError(message, response.status);
    }

    const payload = parseJson(body);
    if (!isTranscriptionResponse(payload)) {
      throw new MoodiApiError('The Moodi backend returned an invalid transcription response.');
    }
    return payload;
  } catch (error) {
    if (error instanceof MoodiApiError) {
      throw error;
    }
    if (controller.signal.aborted) {
      throw new MoodiApiError('The transcription request timed out.');
    }
    throw new MoodiApiError('Could not reach the Moodi backend.');
  } finally {
    clearTimeout(timeout);
  }
}

export async function registerDemoTranscript(testCase: DemoTranscriptCase): Promise<TranscriptionResponse & { session_date: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await moodiFetch(`${getApiUrl()}/demo/transcripts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Maya's plan starts tomorrow, wherever the person showing it is.
      body: JSON.stringify({ case: testCase, time_zone: reminderDeviceZone() }),
      signal: controller.signal,
    });
    const body = await response.text();
    if (!response.ok) throw new MoodiApiError(errorMessage(body, 'The demo transcript could not be loaded.'), response.status);
    const payload = parseJson(body);
    if (!isTranscriptionResponse(payload) || payload.model !== 'fictional-transcript' ||
        !('session_date' in payload) || typeof payload.session_date !== 'string' ||
        !/^\d{4}-\d{2}-\d{2}$/.test(payload.session_date)) {
      throw new MoodiApiError('Moodi could not read the demo transcript.');
    }
    return { ...payload, session_date: payload.session_date };
  } catch (error) {
    if (error instanceof MoodiApiError) throw error;
    throw new MoodiApiError(controller.signal.aborted ? 'The demo transcript request timed out.' : 'Could not reach the Moodi backend.');
  } finally {
    clearTimeout(timeout);
  }
}

export async function getSavedSessionInsights(
  recordingId: string,
  signal: AbortSignal,
): Promise<SessionInsightsResponse> {
  const response = await moodiFetch(`${getApiUrl()}/recordings/${recordingId}/insights?include_todos=true`, {
    cache: 'no-store',
    signal,
  });
  const body = await response.text();
  if (!response.ok) {
    throw new MoodiApiError(errorMessage(body, 'Session insights could not be loaded.'), response.status);
  }
  const payload = parseJson(body);
  if (!isSessionInsightsResponse(payload)) {
    throw new MoodiApiError('The Moodi backend returned an invalid session insights response.');
  }
  return payload;
}

export async function generateSessionInsights(
  recordingId: string,
  sessionDate: string,
): Promise<SessionInsightsResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), INSIGHTS_TIMEOUT_MS);

  try {
    const response = await moodiFetch(`${getApiUrl()}/recordings/${recordingId}/insights?include_todos=true`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_date: sessionDate }),
      signal: controller.signal,
    });
    const body = await response.text();

    if (!response.ok) {
      const message = errorMessage(body, 'Session insights could not be generated.');
      if (response.status === 404 && message === `Recording ${recordingId} was not found`) {
        throw new UploadedRecordingMissingError(message, response.status);
      }
      if (response.status === 409 && message === 'Generate a transcript before requesting session insights') {
        throw new UploadedTranscriptMissingError(message, response.status);
      }
      throw new MoodiApiError(message, response.status);
    }

    const payload = parseJson(body);
    if (!isSessionInsightsResponse(payload)) {
      throw new MoodiApiError('The Moodi backend returned an invalid session insights response.');
    }
    return payload;
  } catch (error) {
    if (error instanceof MoodiApiError) {
      throw error;
    }
    if (controller.signal.aborted) {
      throw new MoodiApiError('The session insights request timed out.');
    }
    throw new MoodiApiError('Could not reach the Moodi backend.');
  } finally {
    clearTimeout(timeout);
  }
}

function preSessionInputs(recordingId: string | null, sessionStartedAt: string | null) {
  return {
    recording_id: recordingId,
    session_started_at: sessionStartedAt,
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
  };
}

async function parsePreSessionResponse(response: Response, message: string, allowEmpty: true): Promise<PreSessionBrief | null>;
async function parsePreSessionResponse(response: Response, message: string): Promise<PreSessionBrief>;
async function parsePreSessionResponse(response: Response, message: string, allowEmpty = false) {
  const body = await response.text();
  if (!response.ok) throw new MoodiApiError(errorMessage(body, message), response.status);
  const payload = parseJson(body);
  if (allowEmpty && payload === null) return null;
  if (!isPreSessionBrief(payload)) {
    throw new MoodiApiError('The Moodi backend returned an invalid pre-session brief.');
  }
  return payload;
}

export async function loadPreSessionBrief(recordingId: string | null, sessionStartedAt: string | null, signal: AbortSignal) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(preSessionInputs(recordingId, sessionStartedAt))) {
    if (value !== null) query.set(key, value);
  }
  const response = await moodiFetch(`${getApiUrl()}/pre-session-insights?${query}`, { signal, cache: 'no-store' });
  if (response.status === 405) return null;
  return parsePreSessionResponse(response, 'Could not load your brief.', true);
}

export async function generatePreSessionBrief(recordingId: string | null, sessionStartedAt: string | null,
  signal: AbortSignal): Promise<PreSessionBrief> {
  const response = await moodiFetch(`${getApiUrl()}/pre-session-insights`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preSessionInputs(recordingId, sessionStartedAt)),
    signal,
  });
  return parsePreSessionResponse(response, 'Could not generate your brief.');
}

export async function savePreSessionReview(recordingId: string | null, sessionStartedAt: string | null,
  review: { brief_id: string; expected_revision: number; reviewed_sections: BriefEdits }, signal: AbortSignal) {
  const response = await moodiFetch(`${getApiUrl()}/pre-session-insights`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...preSessionInputs(recordingId, sessionStartedAt), ...review }),
    signal,
  });
  return parsePreSessionResponse(response, 'Could not save your changes.');
}

export async function getSessionInsightsReview(
  recordingId: string,
): Promise<SessionInsightsReviewResponse | null> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), INSIGHTS_REVIEW_TIMEOUT_MS);

  try {
    const response = await moodiFetch(`${getApiUrl()}/recordings/${recordingId}/insights/summary`, {
      cache: 'no-store',
      signal: controller.signal,
    });
    const body = await response.text();

    if (response.status === 404) {
      return null;
    }
    if (!response.ok) {
      throw new MoodiApiError(
        errorMessage(body, 'Reviewed session insights could not be loaded.'),
        response.status,
      );
    }

    const payload = parseJson(body);
    if (!isSessionInsightsReviewResponse(payload)) {
      throw new MoodiApiError('The Moodi backend returned an invalid insights review response.');
    }
    return payload;
  } catch (error) {
    if (error instanceof MoodiApiError) {
      throw error;
    }
    if (controller.signal.aborted) {
      throw new MoodiApiError('Loading the insights review timed out.');
    }
    throw new MoodiApiError('Could not reach the Moodi backend.');
  } finally {
    clearTimeout(timeout);
  }
}

export async function downloadSessionSummaryPdf(recordingId: string, draftId: string, revision: number) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), INSIGHTS_REVIEW_TIMEOUT_MS);
  try {
    const query = new URLSearchParams({ draft_id: draftId, revision: String(revision) });
    const response = await moodiFetch(`${getApiUrl()}/recordings/${recordingId}/insights/summary.pdf?${query}`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new MoodiApiError(errorMessage(await response.text(), 'Could not prepare the summary PDF.'), response.status);
    }
    if (!response.headers.get('content-type')?.startsWith('application/pdf')) {
      throw new MoodiApiError('The server did not return a summary PDF.');
    }
    return await response.arrayBuffer();
  } catch (error) {
    if (error instanceof MoodiApiError) throw error;
    throw new MoodiApiError('Could not download the summary PDF. Try again.');
  } finally {
    clearTimeout(timeout);
  }
}

export async function saveSessionInsightsReview(
  recordingId: string,
  review: SessionInsightsReviewRequest,
): Promise<SessionInsightsReviewResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), INSIGHTS_REVIEW_TIMEOUT_MS);

  try {
    const response = await moodiFetch(`${getApiUrl()}/recordings/${recordingId}/insights/review`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(review),
      signal: controller.signal,
    });
    const body = await response.text();

    if (!response.ok) {
      throw new MoodiApiError(
        errorMessage(body, 'Reviewed session insights could not be saved.'),
        response.status,
      );
    }

    const payload = parseJson(body);
    if (!isSessionInsightsReviewResponse(payload)) {
      throw new MoodiApiError('The Moodi backend returned an invalid insights review response.');
    }
    return payload;
  } catch (error) {
    if (error instanceof MoodiApiError) {
      throw error;
    }
    if (controller.signal.aborted) {
      throw new MoodiApiError('Saving the insights review timed out.');
    }
    throw new MoodiApiError('Could not reach the Moodi backend.');
  } finally {
    clearTimeout(timeout);
  }
}
