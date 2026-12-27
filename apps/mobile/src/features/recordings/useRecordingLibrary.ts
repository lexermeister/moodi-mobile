import { appClockOffset } from '../demo/appClock';
import { isPrivateSession, reminderDismissalScope, workspacesEnabled } from '../demo/workspaceSession';
import {
  RecordingPresets,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingStatus,
} from 'expo-audio';
import { activateKeepAwakeAsync, deactivateKeepAwake, getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync, openRecordingSettings } from './recordingEnvironment';
import { exportRecording } from './shareRecording';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { canUseDemoTranscripts, type DemoTranscriptCase } from './demoTranscripts';
import { clearPreSessionNote } from '../journey/preSessionNoteStorage';

import {
  deleteBackendRecording,
  generateSessionInsights,
  getSavedSessionInsights,
  getSessionInsightsReview,
  NoSpeechResultError,
  RecordingUploadRejectedError,
  registerDemoTranscript,
  restartDemoBackend,
  saveSessionInsightsReview,
  transcribeRecording,
  UploadedRecordingMissingError,
  UploadedTranscriptMissingError,
  uploadRecording,
} from './recordingApi';
import { SavedAudioUnavailableError } from './audioUploadError';
import {
  clearPersistedRecordings,
  deletePersistedRecording,
  getRecordingUri,
  loadRecordings,
  persistDemoRecording,
  persistFinalizedRecording,
  type RecordingFailedStage,
  type RecordingMetadata,
  updatePersistedRecording,
} from './recordingStorage';
import type {
  SessionInsightsReviewRequest,
  SessionInsightsReviewResponse,
} from './sessionInsightsReviewTypes';
import { RecordingSession, type RecordingPhase } from './recordingSession';
import { initialProcessingStage, type ProcessingStage } from './recordingRecovery';

type StopReason = 'button' | 'background' | 'interruption';

type MicrophonePermission = {
  granted: boolean;
  canAskAgain: boolean;
  known: boolean;
};

const KEEP_AWAKE_TAG = 'moodi-recording';
const recordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  directory: Platform.OS !== 'web' && workspacesEnabled() ? 'cache' as const : 'document' as const,
};

const releaseRecordingKeepAwake = () => deactivateKeepAwake(KEEP_AWAKE_TAG);

async function configureRecordingAudio() {
  await setAudioModeAsync({
    allowsRecording: true,
    allowsBackgroundRecording: false,
    interruptionMode: 'doNotMix',
    playsInSilentMode: true,
    shouldPlayInBackground: false,
    shouldRouteThroughEarpiece: false,
  });
  await activateKeepAwakeAsync(KEEP_AWAKE_TAG);
}

function messageFrom(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function localDateFromIso(isoDate: string) {
  const date = new Date(isoDate);
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeout = setTimeout(() => reject(new Error(message)), timeoutMs);
  });

  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

export function useRecordingLibrary() {
  const [phase, setPhase] = useState<RecordingPhase>('idle');
  const [ownerScope] = useState(reminderDismissalScope);
  const [session] = useState(() => new RecordingSession(setPhase));
  const [recordings, setRecordings] = useState<RecordingMetadata[]>([]);
  const [loadStatus, setLoadStatus] = useState<'loading' | 'loaded' | 'failed'>('loading');
  const isLoading = loadStatus === 'loading';
  const [isPreparingDemo, setIsPreparingDemo] = useState(false);
  const [isRestartingDemo, setIsRestartingDemo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recordingSaveFailed, setRecordingSaveFailed] = useState(false);
  const [microphoneDenied, setMicrophoneDenied] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [permission, setPermission] = useState<MicrophonePermission>({
    granted: false,
    canAskAgain: true,
    known: false,
  });
  const [recordingEvent, setRecordingEvent] = useState<RecordingStatus | null>(null);
  const [finishedRecordingId, setFinishedRecordingId] = useState<string | null>(null);

  const busyRef = useRef(false);
  const playbackBusyRef = useRef(false);
  const processingIdsRef = useRef(new Set<string>());
  const resettingDemoRef = useRef(false);
  const startCancelledRef = useRef(false);
  const startedAtRef = useRef<Date | null>(null);

  const recorder = useAudioRecorder(recordingOptions, setRecordingEvent);
  const recorderState = useAudioRecorderState(recorder, 100);
  const player = useAudioPlayer(null);
  const playerStatus = useAudioPlayerStatus(player);

  const updatePhase = useCallback((next: RecordingPhase) => session.setPhase(next), [session]);

  useEffect(() => {
    session.observeDuration(recorderState.durationMillis);
  }, [recorderState.durationMillis, session]);

  const refreshPermission = useCallback(async () => {
    const response = await getRecordingPermissionsAsync();
    if (response.granted) setMicrophoneDenied(false);
    setPermission({
      granted: response.granted,
      canAskAgain: response.canAskAgain,
      known: true,
    });
    return response;
  }, []);

  const resetAudioSession = useCallback(async () => {
    await Promise.allSettled([
      deactivateKeepAwake(KEEP_AWAKE_TAG),
      setAudioModeAsync({
        allowsRecording: false,
        allowsBackgroundRecording: false,
        interruptionMode: 'doNotMix',
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
      }),
    ]);
  }, []);

  const stopPlayback = useCallback(async () => {
    player.pause();
    try {
      await player.seekTo(0);
    } catch {
      // An unloaded player has no timeline to seek.
    }
    setPlayingId(null);
  }, [player]);

  const saveRecordingUpdate = useCallback(
    async (recording: RecordingMetadata, updates: Partial<RecordingMetadata>) => {
      if (reminderDismissalScope() !== ownerScope) throw new Error('The recording workspace changed.');
      const updated = { ...recording, ...updates };
      await updatePersistedRecording(updated);
      if (reminderDismissalScope() !== ownerScope) throw new Error('The recording workspace changed.');
      setRecordings((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      return updated;
    },
    [ownerScope],
  );

  const processRecording = useCallback(
    async (recording: RecordingMetadata, reupload = false) => {
      if (reminderDismissalScope() !== ownerScope || resettingDemoRef.current || processingIdsRef.current.has(recording.id)) {
        return;
      }

      processingIdsRef.current.add(recording.id);
      let current = recording;
      const firstStage = initialProcessingStage(recording, reupload);
      let failedStage: RecordingFailedStage = firstStage;

      async function run(stage: ProcessingStage) {
        let backendRecordingId = current.backendRecordingId;
        if (current.demoCase && (stage !== 'insights' || !backendRecordingId)) {
          failedStage = 'insights';
          const demo = await registerDemoTranscript(current.demoCase);
          backendRecordingId = demo.recording_id;
          current = await saveRecordingUpdate(current, {
            backendRecordingId, transcript: demo.text, transcriptTurns: demo.turns,
            transcriptionLanguages: demo.languages.map(language => language.code),
            sessionDate: demo.session_date, processingStatus: 'ready_for_insights',
          });
          stage = 'insights';
        }
        if (stage === 'upload' || !backendRecordingId) {
          failedStage = 'upload';
          current = await saveRecordingUpdate(current, {
            backendRecordingId: undefined,
            failedStage: undefined,
            processingError: undefined,
            processingStatus: 'uploading',
          });
          const uri = await getRecordingUri(current);
          if (reminderDismissalScope() !== ownerScope) throw new Error('The recording workspace changed.');
          const uploaded = await uploadRecording(uri);
          backendRecordingId = uploaded.id;
        }

        if (stage !== 'insights') {
          failedStage = 'transcription';
          current = await saveRecordingUpdate(current, {
            backendRecordingId,
            failedStage: undefined,
            processingError: undefined,
            processingStatus: 'transcribing',
          });

          const transcription = await transcribeRecording(backendRecordingId);
          current = await saveRecordingUpdate(current, {
            processingError: undefined,
            processingStatus: 'ready_for_insights',
            transcript: transcription.text,
            transcriptTurns: transcription.turns,
            transcriptionLanguages: transcription.languages.map((language) => language.code),
          });
        }

        failedStage = 'insights';
        current = await saveRecordingUpdate(current, {
          failedStage: undefined,
          processingError: undefined,
          processingStatus: 'generating_insights',
        });
        const insights = await generateSessionInsights(
          backendRecordingId,
          current.sessionDate ?? localDateFromIso(current.createdAt),
        );
        await saveRecordingUpdate(current, {
          failedStage: undefined,
          processingError: undefined,
          processingStatus: 'completed',
          sessionInsights: insights,
          sessionInsightsReview:
            current.sessionInsightsReview?.recording_id === backendRecordingId &&
              current.sessionInsightsReview.draft_id === insights.draft_id &&
              current.sessionInsightsReview.source_version === insights.source_version
              ? current.sessionInsightsReview
              : undefined,
        });
      }

      try {
        await run(firstStage).catch(error => {
          if (firstStage !== 'insights' || !(error instanceof UploadedTranscriptMissingError)) throw error;
          return run('transcription');
        }).catch(error => {
          if (!(error instanceof UploadedRecordingMissingError)) throw error;
          return run('upload');
        });
      } catch (processingError) {
        if (processingError instanceof NoSpeechResultError) failedStage = 'no_speech';
        if (processingError instanceof RecordingUploadRejectedError) failedStage = 'upload_rejected';
        if (processingError instanceof SavedAudioUnavailableError) failedStage = 'audio_unavailable';
        const failure = {
          processingError: messageFrom(processingError, current.demoCase ? 'The demo session could not be processed.' : 'The recording could not be processed.'),
          processingStatus: 'failed' as const,
          failedStage,
        };
        try {
          await saveRecordingUpdate(current, failure);
        } catch {
          // A missing file or storage error can prevent persistence. Keep the outcome visible
          // for a recording the user still has in their library.
          setRecordings(items => items.map(item => item.id === current.id ? { ...current, ...failure } : item));
        }
      } finally {
        processingIdsRef.current.delete(recording.id);
      }
    },
    [ownerScope, saveRecordingUpdate],
  );

  const demoTranscriptsEnabled = !isPrivateSession() && (workspacesEnabled() || canUseDemoTranscripts(Platform.OS, process.env.EXPO_PUBLIC_DEMO_TRANSCRIPTS,
    process.env.EXPO_PUBLIC_API_URL, Platform.OS === 'web' ? globalThis.location?.hostname : undefined));

  const startDemoTranscript = useCallback(async (testCase: DemoTranscriptCase) => {
    if (!demoTranscriptsEnabled ||
      busyRef.current || resettingDemoRef.current || session.phase !== 'idle' || isLoading) return;
    busyRef.current = true;
    setIsPreparingDemo(true);
    setError(null);
    setNotice(null);
    try {
      const recording = await persistDemoRecording(testCase);
      setRecordings(items => [recording, ...items]);
      setFinishedRecordingId(recording.id);
      void processRecording(recording);
    } catch (demoError) {
      setError(messageFrom(demoError, 'The demo session could not be opened.'));
    } finally {
      busyRef.current = false;
      setIsPreparingDemo(false);
    }
  }, [demoTranscriptsEnabled, isLoading, processRecording, session]);

  const finishRecording = useCallback(
    async (reason: StopReason, event?: RecordingStatus): Promise<RecordingMetadata | null> => {
      if (busyRef.current || !session.canFinish) {
        return null;
      }

      busyRef.current = true;
      try {
        return await session.finish(recorder, async ({ sourceUri, durationMs }) => {
          const recording = await persistFinalizedRecording({
            sourceUri,
            createdAt: startedAtRef.current ?? new Date(),
            durationMs,
          });
          setRecordings((current) => [recording, ...current.filter((item) => item.id !== recording.id)]);
          setNotice(
            reason === 'background'
              ? 'Saved after Moodi left the foreground. Preparing your session review.'
              : reason === 'interruption'
                ? 'Saved after an audio interruption. Preparing your session review.'
                : 'Saved. Preparing your session review.',
          );
          setError(null);
          setFinishedRecordingId(recording.id);
          void processRecording(recording);
          return recording;
        }, resetAudioSession, event);
      } catch (finishError) {
        setNotice(null);
        setError(`I couldn’t save your recording. ${messageFrom(finishError, 'Try recording again.')}`);
        setRecordingSaveFailed(true);
        return null;
      } finally {
        startedAtRef.current = null;
        busyRef.current = false;
      }
    },
    [processRecording, recorder, resetAudioSession, session],
  );

  const startRecording = useCallback(async (consentConfirmed: boolean) => {
    if (
      consentConfirmed !== true ||
      // The server refuses it too. Stopping here means nobody records a session that can't be saved.
      appClockOffset() !== 0 ||
      busyRef.current ||
      resettingDemoRef.current ||
      playbackBusyRef.current ||
      session.phase !== 'idle' ||
      AppState.currentState !== 'active'
    ) {
      return;
    }

    busyRef.current = true;
    startCancelledRef.current = false;
    updatePhase('starting');
    setRecordingEvent(null);
    setError(null);
    setRecordingSaveFailed(false);
    setFinishedRecordingId(null);
    setNotice(null);
    setMicrophoneDenied(false);

    try {
      await stopPlayback();
      let microphonePermission = await getRecordingPermissionsAsync();
      if (startCancelledRef.current || AppState.currentState !== 'active') {
        throw new Error('Recording was cancelled because Moodi left the foreground.');
      }
      if (!microphonePermission.granted && microphonePermission.canAskAgain) {
        microphonePermission = await requestRecordingPermissionsAsync();
      }

      setPermission({
        granted: microphonePermission.granted,
        canAskAgain: microphonePermission.canAskAgain,
        known: true,
      });

      if (!microphonePermission.granted) {
        setMicrophoneDenied(true);
        updatePhase('idle');
        return;
      }

      if (startCancelledRef.current || AppState.currentState !== 'active') {
        throw new Error('Recording was cancelled because Moodi left the foreground.');
      }

      await configureRecordingAudio();

      const startedAt = new Date();
      await withTimeout(
        recorder.prepareToRecordAsync({
          ...recordingOptions,
          fileName: `moodi-${startedAt.toISOString().replace(/[:.]/g, '-')}`,
        }),
        15_000,
        'The microphone did not become ready. Check the active audio input and try again.',
      );

      if (startCancelledRef.current || AppState.currentState !== 'active') {
        throw new Error('Recording was cancelled because Moodi left the foreground.');
      }

      startedAtRef.current = startedAt;
      recorder.record();
      updatePhase('recording');
    } catch (startError) {
      if (recorder.isRecording) {
        await recorder.stop().catch(() => undefined);
      }
      startedAtRef.current = null;
      if (startError instanceof Error && ['NotAllowedError', 'PermissionDeniedError'].includes(startError.name)) {
        setMicrophoneDenied(true);
      } else {
        setError(messageFrom(startError, 'Recording could not start.'));
      }
      await resetAudioSession();
      updatePhase('idle');
    } finally {
      busyRef.current = false;
    }
  }, [recorder, resetAudioSession, session, stopPlayback, updatePhase]);

  const pauseRecording = useCallback(async () => {
    try {
      setError(null);
      await session.pause(recorder, releaseRecordingKeepAwake);
    } catch (pauseError) {
      setError(messageFrom(pauseError, 'The recording could not be paused.'));
    }
  }, [recorder, session]);

  const resumeRecording = useCallback(async () => {
    try {
      setError(null);
      await session.resume(recorder, async () => {
        const response = await refreshPermission();
        // Some browsers cannot query permission and return "prompt" for an existing stream.
        if (!response.granted && !response.canAskAgain) {
          throw new Error('Microphone access is unavailable. Allow access to resume, or stop to save this session.');
        }
        await configureRecordingAudio();
      }, () => AppState.currentState === 'active', releaseRecordingKeepAwake);
    } catch (resumeError) {
      setError(messageFrom(resumeError, 'The session could not resume. Try again, or stop to save it.'));
    }
  }, [recorder, refreshPermission, session]);

  const stopRecording = useCallback(() => {
    void finishRecording('button');
  }, [finishRecording]);

  const clearRecordingHandoff = useCallback(() => setFinishedRecordingId(null), []);

  const openSettings = useCallback(async () => {
    setError(null);
    try {
      await openRecordingSettings();
    } catch {
      setError('I couldn’t open Settings. Open your device settings and allow microphone access for Moodi.');
    }
  }, []);

  const togglePlayback = useCallback(
    async (recording: RecordingMetadata) => {
      if (session.phase !== 'idle' || busyRef.current || playbackBusyRef.current || resettingDemoRef.current) {
        return;
      }

      playbackBusyRef.current = true;
      try {
        setError(null);
        if (playingId === recording.id && playerStatus.playing) {
          await stopPlayback();
          return;
        }

        await stopPlayback();
        await setAudioModeAsync({
          allowsRecording: false,
          allowsBackgroundRecording: false,
          interruptionMode: 'doNotMix',
          playsInSilentMode: true,
          shouldPlayInBackground: false,
          shouldRouteThroughEarpiece: false,
        });
        player.replace({ uri: await getRecordingUri(recording), name: 'Moodi recording' });
        setPlayingId(recording.id);
        player.play();
      } catch (playbackError) {
        setError(messageFrom(playbackError, 'The recording could not be played.'));
        await stopPlayback();
      } finally {
        playbackBusyRef.current = false;
      }
    },
    [player, playerStatus.playing, playingId, session, stopPlayback],
  );

  const shareRecording = useCallback(async (recording: RecordingMetadata) => {
    try {
      await exportRecording(recording);
    } catch (shareError) {
      setError(messageFrom(shareError, 'The recording could not be exported.'));
    }
  }, []);

  const deleteRecording = useCallback(
    async (recording: RecordingMetadata) => {
      try {
        if (playingId === recording.id) {
          await stopPlayback();
        }
        // The server goes first. If it cannot be told, the session stays here and can be deleted again.
        if (!isPrivateSession() && recording.backendRecordingId) await deleteBackendRecording(recording.backendRecordingId);
        await deletePersistedRecording(recording);
        setRecordings((current) => current.filter((item) => item.id !== recording.id));
        setFinishedRecordingId(current => current === recording.id ? null : current);
        setNotice(isPrivateSession() ? 'Session removed from history' : 'Recording deleted');
        setError(null);
      } catch (deleteError) {
        setError(messageFrom(deleteError, 'The recording could not be deleted.'));
      }
    },
    [playingId, stopPlayback],
  );

  const restartDemo = useCallback(async () => {
    if (isLoading || resettingDemoRef.current || session.phase !== 'idle' || busyRef.current || processingIdsRef.current.size > 0) {
      throw new Error('Wait for the recording or session processing to finish before restarting the demo.');
    }
    resettingDemoRef.current = true;
    setIsRestartingDemo(true);
    try {
      await stopPlayback();
      await restartDemoBackend();
      await clearPersistedRecordings();
      await clearPreSessionNote();
      setRecordings([]);
      setLoadStatus('loaded');
      setFinishedRecordingId(null);
      setError(null);
      setNotice(null);
      setRecordingSaveFailed(false);
      setMicrophoneDenied(false);
    } finally {
      resettingDemoRef.current = false;
      setIsRestartingDemo(false);
    }
  }, [isLoading, session, stopPlayback]);

  const generateInsights = useCallback(
    (recording: RecordingMetadata, options?: { reupload: boolean }) => {
      void processRecording(recording, options?.reupload);
    },
    [processRecording],
  );

  const saveInsightsReview = useCallback(
    async (
      recording: RecordingMetadata,
      reviewRequest: SessionInsightsReviewRequest,
    ): Promise<SessionInsightsReviewResponse> => {
      if (!recording.backendRecordingId) {
        throw new Error('Generate session insights before reviewing them.');
      }

      try {
        setError(null);
        setNotice(null);
        const review = await saveSessionInsightsReview(
          recording.backendRecordingId,
          reviewRequest,
        );
        await saveRecordingUpdate(recording, { sessionInsightsReview: review });
        setNotice(review.status === 'reviewed' ? 'Session summary reviewed.' : 'Summary changes saved.');
        return review;
      } catch (reviewError) {
        setError(messageFrom(reviewError, 'Reviewed session insights could not be saved.'));
        throw reviewError;
      }
    },
    [saveRecordingUpdate],
  );

  const loadSavedSummary = useCallback(async (recording: RecordingMetadata, signal: AbortSignal) => {
    const { backendRecordingId, sessionInsights } = recording;
    if (!backendRecordingId || !sessionInsights) return;
    const needsMoodSuggestion = !sessionInsights.result.action_candidates.some(candidate => candidate.type === 'record_mood');
    const [summary, refreshed] = await Promise.all([
      sessionInsights.result.status === 'draft' ? getSessionInsightsReview(backendRecordingId) : null,
      needsMoodSuggestion ? getSavedSessionInsights(backendRecordingId, signal).catch(() => null) : null,
    ]);
    if (signal.aborted) return;
    const matchesDraft = (result: { recording_id: string; draft_id?: string; source_version: string }) =>
      result.recording_id === backendRecordingId && result.draft_id === sessionInsights.draft_id &&
      result.source_version === sessionInsights.source_version;
    const updates: Partial<RecordingMetadata> = {};
    if (summary && matchesDraft(summary) && JSON.stringify(summary) !== JSON.stringify(recording.sessionInsightsReview)) {
      updates.sessionInsightsReview = summary;
    }
    if (refreshed && matchesDraft(refreshed) && refreshed.result.action_candidates.some(candidate => candidate.type === 'record_mood')) {
      updates.sessionInsights = refreshed;
    }
    if (Object.keys(updates).length) await saveRecordingUpdate(recording, updates);
  }, [saveRecordingUpdate]);

  const markSummaryExported = useCallback((recording: RecordingMetadata, draftId: string, revision: number) =>
    saveRecordingUpdate(recording, { summaryExport: { draftId, revision } }), [saveRecordingUpdate]);

  useEffect(() => {
    let active = true;
    Promise.all([loadRecordings(), getRecordingPermissionsAsync()])
      .then(async ([savedRecordings, microphonePermission]) => {
        const recoveredRecordings: RecordingMetadata[] = [];
        let interruptedId: string | null = null;
        for (const recording of savedRecordings) {
          if (!active || reminderDismissalScope() !== ownerScope) return;
          if (
            recording.processingStatus === 'uploading' ||
            recording.processingStatus === 'transcribing' ||
            recording.processingStatus === 'generating_insights' ||
            recording.processingStatus === 'ready_for_insights'
          ) {
            interruptedId ??= recording.id;
            recoveredRecordings.push(
              await updatePersistedRecording({
                ...recording,
                failedStage:
                  recording.processingStatus === 'uploading'
                    ? 'upload'
                    : recording.processingStatus === 'generating_insights' ||
                        recording.processingStatus === 'ready_for_insights'
                      ? 'insights'
                      : 'transcription',
                processingError: 'Processing was interrupted.',
                processingStatus: 'failed',
              }),
            );
          } else {
            recoveredRecordings.push(recording);
          }
        }

        if (active) {
          setRecordings(recoveredRecordings);
          if (interruptedId) setFinishedRecordingId(current => current ?? interruptedId);
          setLoadStatus('loaded');
          setPermission({
            granted: microphonePermission.granted,
            canAskAgain: microphonePermission.canAskAgain,
            known: true,
          });
        }
      })
      .catch((loadError) => {
        if (active) {
          setLoadStatus('failed');
          setError(messageFrom(loadError, 'Saved recordings could not be loaded.'));
        }
      });

    return () => {
      active = false;
    };
  }, [refreshPermission, ownerScope]);

  useEffect(() => {
    if (!recordingEvent || !session.canFinish || busyRef.current) {
      return;
    }

    if (recordingEvent.hasError || recordingEvent.mediaServicesDidReset || recordingEvent.isFinished) {
      const timeout = setTimeout(() => void finishRecording('interruption', recordingEvent), 0);
      return () => clearTimeout(timeout);
    }
  }, [finishRecording, phase, recordingEvent, session]);

  useEffect(() => {
    if (!playingId || (!playerStatus.didJustFinish && !playerStatus.error)) {
      return;
    }

    const timeout = setTimeout(() => {
      if (playerStatus.error) {
        setError(playerStatus.error);
      }
      void stopPlayback();
    }, 0);

    return () => clearTimeout(timeout);
  }, [playerStatus.didJustFinish, playerStatus.error, playingId, stopPlayback]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshPermission();
        return;
      }

      void stopPlayback();
      if (session.phase === 'starting') {
        startCancelledRef.current = true;
      } else if (session.background()) {
        void finishRecording('background');
      }
    });

    return () => subscription.remove();
  }, [finishRecording, refreshPermission, session, stopPlayback]);

  useEffect(
    () => () => {
      void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
      player.pause();
      if (session.canFinish) {
        void recorder.stop().catch(() => undefined);
      }
    },
    [player, recorder, session],
  );

  return {
    clearRecordingHandoff,
    demoTranscriptsEnabled,
    deleteRecording,
    durationMs: phase === 'recording'
      ? Math.max(session.durationMs, recorderState.durationMillis) : session.durationMs,
    error,
    isBusy: phase === 'starting' || phase === 'stopping' || phase === 'pausing' || phase === 'resuming' || isRestartingDemo,
    hasActiveSession: phase !== 'idle',
    isPaused: phase === 'paused' || phase === 'resuming',
    isTransitioning: phase === 'pausing' || phase === 'resuming',
    isLoading,
    recordingsLoadFailed: loadStatus === 'failed',
    recordingSaveFailed,
    isRecording: phase === 'recording',
    isPreparingDemo,
    isRestartingDemo,
    isStarting: phase === 'starting',
    isStopping: phase === 'stopping',
    microphoneDenied,
    notice,
    openSettings,
    permission,
    pauseRecording,
    resumeRecording,
    startDemoTranscript,
    startRecording,
    stopRecording,
    finishedRecordingId,
    playingId: playerStatus.playing ? playingId : null,
    recordings,
    showRecordingHandoff: setFinishedRecordingId,
    restartDemo,
    generateInsights,
    saveInsightsReview,
    loadSavedSummary,
    markSummaryExported,
    shareRecording,
    togglePlayback,
  };
}
