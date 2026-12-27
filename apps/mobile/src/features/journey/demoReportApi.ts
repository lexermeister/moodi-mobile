import { reminderDeviceZone } from '../reminders/actionReminderRules';
import { moodiFetch } from '../demo/workspaceSession';
import { reportUrl } from './preSessionSampleApi';

const path = '/api/demo/cycle/report-link';

export type DemoReport = { recording_id: string; session_started_at: string; brief_id: string; expected_revision: number };
/** `current` is false when the link opens an earlier version of this report. */
export type DemoReportLink = { link_id: string; expires_at: number; current: boolean };
/** The server shares a report only when all of it comes from the demo's own sessions. */
export type DemoReportState = { shareable: boolean; link: DemoReportLink | null };

async function linkRequest(suffix = '', init?: RequestInit) {
  const response = await moodiFetch(path + suffix, init);
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(typeof data?.detail === 'string' ? data.detail : 'Could not update the report link.');
  return data;
}

function linkFrom(data: Partial<DemoReportLink> | null): DemoReportLink {
  if (typeof data?.link_id !== 'string' || !Number.isSafeInteger(data.expires_at)) throw new Error('Could not read the report link.');
  return { link_id: data.link_id, expires_at: data.expires_at!, current: data.current !== false };
}

export async function loadDemoReportState({ expected_revision, ...report }: DemoReport, signal: AbortSignal): Promise<DemoReportState> {
  const query = new URLSearchParams({ ...report, expected_revision: String(expected_revision), time_zone: reminderDeviceZone() });
  const data = await linkRequest(`?${query}`, { signal });
  return { shareable: data?.shareable === true, link: data?.link ? linkFrom(data.link) : null };
}

export async function createDemoReportLink(report: DemoReport) {
  const data = await linkRequest('', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...report, time_zone: reminderDeviceZone() }) });
  return { link: linkFrom(data), url: reportUrl(data) };
}

export async function revokeDemoReportLink(id: string) {
  await linkRequest(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
