import { capturedEntryDate, savedMoodFeelings, savedMoodNotes, savedMoodSummary } from '../actions/moodEntryPresentation.ts';
import { otherMeasures } from '../actions/moodMeasures.ts';
import type { listActions } from '../actions/actionsApi';
import type { JourneyActionEntry } from './completedActionTimeline';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { writtenThatDay } from './journeyNotes.ts';
import { appNow } from '../demo/appClock.ts';

// Bound the excerpt for screen readers too. The row fits it to one line at the available width.
const previewLength = 42;

export function journalPreview(item: JourneyActionEntry, title: string): string | null {
  const normalize = (text: string) => text.trim().replace(/\s+/g, ' ').replace(/[.!?]$/, '').toLowerCase();
  const distinct = (value?: string | null) => {
    const text = value?.trim().replace(/\s+/g, ' ');
    return text && normalize(text) !== normalize(title) ? text : null;
  };

  let text: string | null;
  switch (item.kind) {
    case 'mood': {
      const { values } = item.entry;
      const summary = distinct(savedMoodSummary(item.entry));
      text = summary && [...summary].length <= previewLength ? summary : distinct(values.session_note) || summary ||
        savedMoodNotes(values).map(note => distinct(note.text)).find(Boolean) || savedMoodFeelings(values) ||
        otherMeasures(values).join(' · ') || null;
      break;
    }
    case 'practice':
      text = distinct(item.attempt.notes_summary) || distinct(item.attempt.notes);
      break;
    case 'activity':
      text = distinct(item.attempt.how_it_went_summary) || distinct(item.attempt.how_it_went) || distinct(item.attempt.feelings_after);
      break;
    case 'todo':
      // The row already names the to-do and its outcome. Its instructions are not something that happened.
      text = distinct(item.reports?.at(-1)?.note);
      break;
    case 'note':
      text = distinct(item.note.text);
      break;
  }
  if (!text) return null;
  const chars = [...text];
  if (chars.length <= previewLength) return text;
  const start = chars.slice(0, previewLength).join('');
  const boundary = start.lastIndexOf(' ');
  return (chars[previewLength] === ' ' || boundary < 0 ? start : start.slice(0, boundary)) + '…';
}

export function actionTimeLabel(item: JourneyActionEntry) {
  // Mood entries keep their original wall-clock date even after travelling.
  const captured = item.kind === 'mood';
  const date = captured ? capturedEntryDate(item.entry) : new Date(item.occurredAt);
  const timeZone = captured ? 'UTC' : undefined;
  const year = captured ? date.getUTCFullYear() : date.getFullYear();
  const day = date.toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', timeZone,
    ...(year !== appNow().getFullYear() ? { year: 'numeric' } : {}),
  });
  if (item.kind === 'note' && !writtenThatDay(item.note)) return day;
  const time = date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', timeZone });
  return `${day} · ${time}`;
}

export function formatDuration(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
export function sessionDate(recording: RecordingMetadata) {
  // Date-only session dates represent local calendar days, not UTC midnight.
  return recording.sessionDate ? new Date(`${recording.sessionDate}T12:00:00`) : new Date(recording.createdAt);
}
export function sessionDateLabel(date: Date) {
  return date.toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric',
    ...(date.getFullYear() !== appNow().getFullYear() ? { year: 'numeric' } : {}),
  });
}
export function sessionCommitmentCounts(
  recordings: RecordingMetadata[], actions: Awaited<ReturnType<typeof listActions>>,
) {
  const sources = new Map(recordings.flatMap(recording =>
    recording.backendRecordingId && recording.sessionInsights?.source_version
      ? [[recording.backendRecordingId, recording.sessionInsights.source_version] as const] : []));
  const commitments = new Map<string, Set<string>>();
  for (const action of actions) {
    const id = action.recording_id;
    if (sources.get(id) !== action.transcript_version || !action.transcript_version) continue;
    // A to-do's ID follows the commitment across drafts. Its draft-local candidate number can be reused.
    const identity = action.type === 'todo' ? action.id : action.candidate_id || action.id;
    const seen = commitments.get(id) ?? new Set<string>();
    seen.add(`${action.type}:${identity}`);
    commitments.set(id, seen);
  }
  return new Map([...commitments].map(([id, seen]) => [id, seen.size]));
}
export function isProcessing(recording: RecordingMetadata) {
  return ['uploading', 'transcribing', 'ready_for_insights', 'generating_insights']
    .includes(recording.processingStatus ?? 'local');
}
export function sessionProcessingMessage(recording: RecordingMetadata) {
  switch (recording.processingStatus ?? 'local') {
    case 'local': return 'Preparing to upload your recording…';
    case 'uploading': return 'Uploading your recording…';
    case 'transcribing': return 'Preparing the transcript…';
    case 'ready_for_insights': return 'Transcript ready. Preparing the session summary…';
    case 'generating_insights': return 'Generating the session summary…';
    case 'failed': return recording.processingError ?? 'Processing stopped before the session was ready.';
    default: return null;
  }
}

export function recordingHandoffState(recording: RecordingMetadata) {
  if (recording.processingStatus === 'failed') return 'failed';
  if (recording.processingStatus !== 'completed') return 'processing';
  const result = recording.sessionInsights?.result;
  return result?.status === 'draft' && result.sections.some(section => section.bullets.length > 0)
    ? 'ready' : 'limited';
}

// About 200 words, or a minute of reading. Summaries saved before the short layout are longer.
const openSummaryLength = 1400;

export function summaryFolds(sections: { bullets: string[] }[]) {
  const length = sections.reduce((total, section) => total + section.bullets.join('').length, 0);
  return sections.length > 2 && length > openSummaryLength;
}

export function hasSessionTranscript(recording: RecordingMetadata) {
  return Boolean(recording.transcriptTurns?.length || recording.transcript?.trim());
}
export function sortedSessions(recordings: RecordingMetadata[]) {
  return [...recordings].sort((a, b) => sessionDate(b).getTime() - sessionDate(a).getTime() || b.createdAt.localeCompare(a.createdAt));
}
