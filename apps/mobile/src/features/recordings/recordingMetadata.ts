import {
  type SessionInsightsResponse,
} from './sessionInsightsTypes';
import {
  isSessionInsightsReviewResponse,
  type SessionInsightsReviewResponse,
} from './sessionInsightsReviewTypes';
import { workspaceTranscriptCases, type DemoTranscriptCase } from './demoTranscripts';
import { isTranscriptTurn, type TranscriptTurn } from './transcriptionTypes';

export type RecordingMetadata = {
  id: string;
  demoCase?: DemoTranscriptCase;
  fileName: string;
  createdAt: string;
  sessionDate?: string;
  durationMs: number;
  sizeBytes: number;
  backendRecordingId?: string;
  processingStatus?: RecordingProcessingStatus;
  processingError?: string;
  transcript?: string;
  transcriptTurns?: TranscriptTurn[];
  transcriptionLanguages?: string[];
  sessionInsights?: SessionInsightsResponse;
  sessionInsightsReview?: SessionInsightsReviewResponse;
  summaryExport?: { draftId: string; revision: number };
  failedStage?: RecordingFailedStage;
};

type StoredRecordingMetadata = Omit<RecordingMetadata, 'sessionInsights'> & {
  sessionInsights?: unknown;
};

export type RecordingFailedStage = 'upload' | 'upload_rejected' | 'transcription' | 'no_speech' | 'insights' | 'audio_unavailable';

export type RecordingProcessingStatus =
  | 'local'
  | 'uploading'
  | 'transcribing'
  | 'ready_for_insights'
  | 'generating_insights'
  | 'completed'
  | 'failed';

export function isRecordingMetadata(value: unknown, extensions: readonly string[] = ['.m4a']): value is StoredRecordingMetadata {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const item = value as Partial<RecordingMetadata>;
  const processingStatuses: RecordingProcessingStatus[] = [
    'local',
    'uploading',
    'transcribing',
    'ready_for_insights',
    'generating_insights',
    'completed',
    'failed',
  ];

  return (
    typeof item.id === 'string' &&
    typeof item.fileName === 'string' &&
    (item.demoCase === undefined
      ? extensions.some(extension => extension !== '.demo-session' && item.fileName!.endsWith(extension))
      : extensions.includes('.demo-session') && item.fileName === `${item.id}.demo-session` &&
        workspaceTranscriptCases.some(testCase => testCase.id === item.demoCase)) &&
    typeof item.createdAt === 'string' &&
    Number.isFinite(Date.parse(item.createdAt)) &&
    (item.sessionDate === undefined || /^\d{4}-\d{2}-\d{2}$/.test(item.sessionDate)) &&
    typeof item.durationMs === 'number' &&
    item.durationMs >= 0 &&
    typeof item.sizeBytes === 'number' &&
    (item.demoCase ? item.sizeBytes === 0 : item.sizeBytes > 0) &&
    (item.backendRecordingId === undefined || typeof item.backendRecordingId === 'string') &&
    (item.processingStatus === undefined || processingStatuses.includes(item.processingStatus)) &&
    (item.processingError === undefined || typeof item.processingError === 'string') &&
    (item.transcript === undefined || typeof item.transcript === 'string') &&
    (item.transcriptTurns === undefined ||
      (Array.isArray(item.transcriptTurns) && item.transcriptTurns.every(isTranscriptTurn))) &&
    (item.transcriptionLanguages === undefined ||
      (Array.isArray(item.transcriptionLanguages) &&
        item.transcriptionLanguages.every((language) => typeof language === 'string'))) &&
    (item.sessionInsights === undefined || typeof item.sessionInsights === 'object') &&
    (item.sessionInsightsReview === undefined ||
      isSessionInsightsReviewResponse(item.sessionInsightsReview)) &&
    (item.summaryExport === undefined || (item.summaryExport &&
      typeof item.summaryExport.draftId === 'string' && Number.isSafeInteger(item.summaryExport.revision) &&
      item.summaryExport.revision >= 1)) &&
    (item.failedStage === undefined ||
      ['upload', 'upload_rejected', 'transcription', 'no_speech', 'insights', 'audio_unavailable'].includes(item.failedStage))
  );
}
