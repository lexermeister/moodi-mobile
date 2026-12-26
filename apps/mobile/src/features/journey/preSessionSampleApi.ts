import { moodiFetch, workspaceApiUrl } from '../demo/workspaceSession';
import { isPreSessionBrief, type BriefEdits, type PreSessionBrief } from './preSessionBrief';

export type SampleLink = { link_id: string; expires_at: number; active: boolean; includes_note: boolean };
export type PatientSample = {
  brief: PreSessionBrief & { revision: number };
  note: string;
  suggested_note: string;
  suggested_discussion: string;
  link: SampleLink | null;
};

export class SampleRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function validatedSample(value: unknown): PatientSample {
  if (!value || typeof value !== 'object') throw new Error('The fictional report could not be read.');
  const item = value as Partial<PatientSample>;
  const link = item.link;
  if (!isPreSessionBrief(item.brief) || !item.brief.revision || !item.brief.facts ||
    typeof item.note !== 'string' || typeof item.suggested_note !== 'string' || typeof item.suggested_discussion !== 'string' ||
    (link !== null && (!link || typeof link.link_id !== 'string' || !Number.isSafeInteger(link.expires_at) ||
      typeof link.active !== 'boolean' || typeof link.includes_note !== 'boolean'))) {
    throw new Error('The fictional report could not be read.');
  }
  return item as PatientSample;
}

async function sampleRequest(recordingId: string, suffix: string, init?: RequestInit) {
  const base = workspaceApiUrl();
  if (!base) throw new SampleRequestError('Fictional reports are unavailable.', 404);
  const response = await moodiFetch(`${base}/pre-session-samples/${encodeURIComponent(recordingId)}${suffix}`, {
    cache: 'no-store', ...init,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new SampleRequestError(
    typeof data?.detail === 'string' ? data.detail : 'Could not open the fictional report.', response.status,
  );
  return data;
}

/** A report link must open this site's own report page, with the key after the #. */
export function reportUrl(data: { url?: unknown } | null) {
  if (typeof data?.url !== 'string') throw new Error('Could not read the report link.');
  const url = new URL(data.url);
  const base = workspaceApiUrl();
  const browserOrigin = typeof location === 'undefined' ? undefined : location.origin;
  if (!base || url.origin !== new URL(base, browserOrigin).origin || url.pathname !== '/pre-session-report' ||
    url.search || !/^#[A-Za-z0-9_-]{43}$/.test(url.hash)) {
    throw new Error('Could not read the report link.');
  }
  return url.href;
}

const json = (method: string, data: object) => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
});

export async function loadSample(recordingId: string, signal?: AbortSignal) {
  const value = await sampleRequest(recordingId, '', { signal });
  return value === null ? null : validatedSample(value);
}

export async function openSample(recordingId: string) {
  return validatedSample(await sampleRequest(recordingId, '', { method: 'POST' }));
}

export async function editSample(recordingId: string, sample: PatientSample, edits: BriefEdits, note: string, signal?: AbortSignal) {
  return validatedSample(await sampleRequest(recordingId, '', {
    ...json('PUT', { expected_revision: sample.brief.revision, reviewed_sections: edits, note }), signal,
  }));
}

export async function shareSample(recordingId: string, sample: PatientSample, includeNote: boolean) {
  const data = await sampleRequest(recordingId, '/link', json('POST', {
    expected_revision: sample.brief.revision, previous_link_id: sample.link?.link_id ?? null, include_note: includeNote,
  }));
  return { sample: validatedSample(data.sample), url: reportUrl(data) };
}

export async function revokeSample(recordingId: string, linkId: string) {
  return validatedSample(await sampleRequest(recordingId, `/link/${encodeURIComponent(linkId)}`, { method: 'DELETE' }));
}
