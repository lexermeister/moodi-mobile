import { useInspectorSource } from '../agent/inspectSession';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, BackHandler, Platform, Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';
import { usePreventRemove } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Button, Card, typography } from '@/ui/components';
import { ActionIcon } from '@/ui/ActionIcon';
import { theme } from '@/ui/theme';
import { Alert } from '@/ui/alert';
import { ActivitySetupCard } from '../actions/ActivitySetupCard';
import { PracticeSetupCard } from '../actions/PracticeSetupCard';
import { RecordMoodSetupCard, type RecordMoodSessionState } from '../actions/RecordMoodSetupCard';
import { TodoSetupCard } from '../actions/TodoSetupCard';
import { todoTitle } from '../actions/todoTypes';
import {
  confirmActionReviews, getActionReviewConfirmation, getActivityCandidateResolution,
  getPracticeCandidateResolution, getRatingCandidateResolution, getTodoCandidateResolution, isMissingRecordingForActionReview,
} from '../actions/actionsApi';
import { isPrivateSession, workspacesEnabled } from '../demo/workspaceSession';
import { activityTitle, agreedRhythm } from '../actions/actionPresentation';
import { initialMoodSchedule, initialSchedule, plannedFor, type ActionSchedule } from '../actions/actionSchedule';
import { measurementLabels } from '../actions/moodSetup';
import { practiceTitle } from '../actions/practiceFlowDomain';
import { suggestsSchedule } from '../actions/repeatSchedule';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { recordingRecovery, retryProcessingLabel } from '../recordings/recordingRecovery';
import { downloadSessionSummaryPdf, MoodiApiError } from '../recordings/recordingApi';
import { currentReviewItems, currentSavedSummary } from '../recordings/sessionInsightsReviewTypes';
import { shareSummaryPdf } from '../recordings/shareSummaryPdf';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';
import { SessionInsightsEditor } from '../recordings/SessionInsightsEditor';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { TherapistSharePanel } from './TherapistSharePanel';
import { SessionStatusBadge } from './SessionStatusBadge';
import { matchesReviewedSnapshot, sessionStage } from './sessionStage';
import { useTherapistReview } from './useTherapistReview';
import { SummaryPoints } from './SummaryPoints';
import { SessionBack, SessionReviewLayout } from './SessionReviewLayout';
import { formatDuration, hasSessionTranscript, isProcessing, sessionDate, sessionProcessingMessage, summaryFolds } from './sessionPresentation';
import { actionReviewComplete, activityCandidates, isActionResolved, reviewableActionCandidates, summaryReviewRequest } from './sessionReviewDomain';

type Candidate = ReturnType<typeof reviewableActionCandidates>[number];
const candidateKinds = {
  record_mood: 'mood', do_enjoyable_or_meaningful_activity: 'activity',
  practise_relaxation_breathing: 'practice', todo: 'todo',
} as const;
type ActionState = RecordMoodSessionState;
type ActionReview = { status: ActionState; approvedTitle?: string; schedule?: ActionSchedule };

function actionTitle(candidate: Candidate) {
  if (candidate.type === 'record_mood') return 'Record mood';
  if (candidate.type === 'practise_relaxation_breathing') return practiceTitle(candidate);
  if (candidate.type === 'todo') return todoTitle(candidate.title, candidate.exact_task);
  return activityTitle(candidate);
}

async function loadActionReview(recordingId: string, candidate: Candidate): Promise<ActionReview> {
  const result = await (candidate.type === 'record_mood' ? getRatingCandidateResolution(recordingId, candidate.id) :
    candidate.type === 'practise_relaxation_breathing' ? getPracticeCandidateResolution(recordingId, candidate.id) :
    candidate.type === 'todo' ? getTodoCandidateResolution(recordingId, candidate.id) :
      getActivityCandidateResolution(recordingId, candidate.id));
  return {
    status: result.status === 'activated' ? 'active' : result.status === 'rejected' ? 'not_added' : result.status,
    approvedTitle: result.action?.type === 'todo' ?
      todoTitle(result.action.title, result.action.settings.exact_task) : undefined,
    schedule: result.action?.schedule,
  };
}

/** The approved schedule, else the suggested one. Older summaries have only the agreed wording. */
function actionTiming(candidate: Candidate, approved?: ActionSchedule) {
  const suggested = suggestsSchedule(candidate.suggested_schedule);
  const schedule = approved ?? (!suggested ? undefined :
    candidate.type === 'record_mood' ? initialMoodSchedule(candidate) : initialSchedule(candidate));
  return plannedFor(schedule) ?? (suggested ? null : agreedRhythm({ frequency: candidate.type === 'todo' ? null : candidate.frequency, timing: candidate.timing }));
}

export function JourneySummary({ navigation, recording, onClose, onRecordAgain, initialTranscriptOpen, initialActivityCandidateId, recordingDetails, transcript }: {
  navigation: ReactNode;
  recording: RecordingMetadata;
  onClose: () => void;
  onRecordAgain: () => void;
  initialTranscriptOpen: boolean;
  initialActivityCandidateId?: string;
  recordingDetails: (reviewOptions: ReactNode) => ReactNode;
  transcript: ReactNode;
}) {
  const library = useSharedRecordingLibrary();
  useInspectorSource(recording, true);
  const insights = recording.sessionInsights;
  const { backendRecordingId: recordingId } = recording;
  const draftId = insights?.draft_id;
  const sourceVersion = insights?.source_version;
  const review = currentSavedSummary(recording);
  const revision = review?.revision ?? 1;
  const summaryReviewed = review?.status === 'reviewed';
  const exported = Boolean(recording.summaryExport && recording.summaryExport.draftId === draftId &&
    recording.summaryExport.revision === revision);
  const candidates = useMemo(() => reviewableActionCandidates(insights), [insights]);
  const needsMoodSuggestion = Boolean(draftId && !candidates.some(candidate => candidate.type === 'record_mood'));
  const reviewRequest = summaryReviewRequest(insights);
  const summaryAvailable = Boolean(reviewRequest && recordingId);
  const processing = isProcessing(recording) || recording.processingStatus === 'local';
  const failed = recording.processingStatus === 'failed';
  const recovery = recordingRecovery(recording);
  const recordingBusy = library.hasActiveSession || library.isBusy;
  const transcriptReady = recording.processingStatus === 'ready_for_insights' || recording.processingStatus === 'generating_insights';
  const limited = insights?.result.status === 'insufficient_source';
  const processingMessage = transcriptReady ? 'Transcript ready. Preparing your session summary…' : sessionProcessingMessage(recording);

  const [selectedId, setSelectedId] = useState(() =>
    insights?.result.action_candidates.some(candidate =>
      candidate.id === initialActivityCandidateId && candidate.type === 'do_enjoyable_or_meaningful_activity')
      ? activityCandidates(insights)[0]?.id : undefined);
  const [sourceId, setSourceId] = useState<string>();
  const [transcriptOpen, setTranscriptOpen] = useState(initialTranscriptOpen);
  const [editing, setEditing] = useState(false);
  const [editorDirty, setEditorDirty] = useState(false);
  const [states, setStates] = useState<Record<string, ActionReview>>({});
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<'retry' | 'missing_recording' | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmingEmpty, setConfirmingEmpty] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [reviewRefresh, setReviewRefresh] = useState(0);
  const [confirmationError, setConfirmationError] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [summaryConflict, setSummaryConflict] = useState(false);
  const [summaryRefresh, setSummaryRefresh] = useState(0);
  const [completedSummaryRefresh, setCompletedSummaryRefresh] = useState(-1);
  const [summaryOperation, setSummaryOperation] = useState<'review' | 'pdf' | null>(null);
  const [exportedHere, setExportedHere] = useState<{ draftId: string; revision: number }>();
  const summaryInFlight = useRef(false);
  const { loadSavedSummary } = library;
  const refreshSummary = useEffectEvent((signal: AbortSignal) => loadSavedSummary(recording, signal));
  const refreshingSummary = summaryAvailable && !processing && !failed && completedSummaryRefresh !== summaryRefresh;
  const summaryBusy = Boolean(summaryOperation || refreshingSummary);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const actionsAnchor = useRef<ComponentRef<typeof View>>(null);
  const actionsOffset = useRef(0);
  const returnToActions = useRef(false);

  const pending = candidates.filter(candidate => !isActionResolved(states[candidate.id]?.status));
  const selected = candidates.find(candidate => candidate.id === selectedId);
  const sourceOpen = selected !== undefined && selected.id === sourceId;
  const actionsReady = Boolean(recordingId && draftId && loaded && !loadError);
  const missingServerRecording = loadError === 'missing_recording';
  const showActions = !processing && !failed && candidates.length > 0;
  const shareRecordingId = Platform.OS === 'web' && recording.demoCase && workspacesEnabled() && !isPrivateSession() &&
    summaryAvailable && !processing && !failed && !limited ? recordingId : undefined;
  const therapist = useTherapistReview(shareRecordingId,
    [draftId, revision, summaryReviewed, confirmed, reviewRefresh].join(':'));
  const therapistReview = summaryConflict ? undefined : therapist.review;
  const matchingReview = matchesReviewedSnapshot(recording, therapistReview);
  const decisionSaved = therapistReview?.status === 'approved' || therapistReview?.status === 'rejected';
  const canShare = Boolean(matchingReview && !decisionSaved && (confirmed || !candidates.length));
  const stage = sessionStage(recording, { review: therapistReview,
    needsReview: confirmed || !candidates.length ? false : actionsReady ? true : undefined });
  const shouldConfirm = Boolean(showActions && actionsReady &&
    !pending.length && !confirmed && !confirmationError &&
    (!needsMoodSuggestion || completedSummaryRefresh === summaryRefresh));
  useRecordingAnnouncement(transcriptOpen ? null : recovery?.message ?? (processing ? processingMessage : null));

  usePreventRemove(editing && editorDirty, ({ repeat }) => {
    Alert.alert('Discard changes?', 'Your unsaved summary edits will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', onPress: () => { setEditorDirty(false); repeat(); } },
    ]);
  });

  useEffect(() => {
    if (!recordingId || !draftId || processing || failed) return;
    const controller = new AbortController();
    void refreshSummary(controller.signal).then(() => {
      if (!controller.signal.aborted) setSummaryConflict(false);
    }).catch(() => {
      if (!controller.signal.aborted && summaryRefresh) setReviewError('Couldn’t reload the latest summary. Try again.');
    }).finally(() => {
      if (!controller.signal.aborted) setCompletedSummaryRefresh(summaryRefresh);
    });
    return () => controller.abort();
  }, [draftId, failed, processing, recordingId, summaryRefresh]);

  function jumpToActions() {
    const anchor = actionsAnchor.current;
    if (Platform.OS === 'web' && anchor instanceof HTMLElement) {
      anchor.scrollIntoView({ block: 'start', inline: 'nearest' });
      anchor.focus({ preventScroll: true });
      return;
    }
    scroll.current?.scrollTo({ y: actionsOffset.current, animated: false });
    if (anchor) AccessibilityInfo.sendAccessibilityEvent(anchor, 'focus');
  }

  function closeAction() {
    returnToActions.current = true;
    setSourceId(undefined);
    setSelectedId(undefined);
    setReviewRefresh(value => value + 1);
    if (!selected || !recordingId) return;
    // The schedule may have been approved or edited on the page that just closed.
    void loadActionReview(recordingId, selected).then(({ schedule }) => setStates(previous =>
      previous[selected.id] ? { ...previous, [selected.id]: { ...previous[selected.id], schedule } } : previous), () => {});
  }

  function closeEditor() {
    setEditorDirty(false);
    setEditing(false);
  }

  useEffect(() => {
    if (processing || failed || !recordingId || !draftId || !candidates.length) return;
    let current = true;
    void Promise.all([
      getActionReviewConfirmation(recordingId),
      Promise.all(candidates.map(async candidate => [candidate.id, await loadActionReview(recordingId, candidate)] as const)),
    ]).then(([confirmation, resolutions]) => {
      if (!current) return;
      setLoadError(null);
      setConfirmed(actionReviewComplete(insights, confirmation));
      setStates(previous => Object.fromEntries(resolutions.map(([id, state]) =>
        [id, isActionResolved(previous[id]?.status) ? previous[id] : state])));
      setLoaded(true);
    }).catch(error => {
      if (current) setLoadError(isMissingRecordingForActionReview(error, recordingId) ? 'missing_recording' : 'retry');
    });
    return () => { current = false; };
  }, [candidates, draftId, failed, insights, loadAttempt, processing, recordingId]);

  useEffect(() => {
    if (!shouldConfirm || !recordingId || !draftId || !sourceVersion) return;
    let current = true;
    void confirmActionReviews(recordingId, draftId, sourceVersion).then(() => {
      if (current) setConfirmed(true);
    }).catch(() => { if (current) setConfirmationError(true); });
    return () => { current = false; };
  }, [draftId, recordingId, shouldConfirm, sourceVersion]);

  useEffect(() => {
    if (Platform.OS !== 'android' || (!selected && (!transcriptOpen || initialTranscriptOpen))) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sourceOpen) setSourceId(undefined);
      else if (selected) { returnToActions.current = true; setSelectedId(undefined); }
      else setTranscriptOpen(false);
      return true;
    });
    return () => subscription.remove();
  }, [initialTranscriptOpen, selected, sourceOpen, transcriptOpen]);

  async function markReviewed() {
    if (!reviewRequest || summaryInFlight.current || summaryReviewed || refreshingSummary) return;
    summaryInFlight.current = true;
    setSummaryOperation('review');
    setReviewError(null);
    try {
      await library.saveInsightsReview(recording, {
        ...reviewRequest,
        items: review ? currentReviewItems(review) : reviewRequest.items,
        operation: 'mark_reviewed',
        expected_revision: revision,
      });
    } catch (error) {
      if (error instanceof MoodiApiError && error.status === 409) setSummaryConflict(true);
      setReviewError('Couldn’t mark the summary as reviewed.');
    } finally {
      summaryInFlight.current = false;
      setSummaryOperation(null);
    }
  }

  async function exportPdf() {
    if (!recordingId || !draftId || summaryInFlight.current || refreshingSummary) return;
    summaryInFlight.current = true;
    setSummaryOperation('pdf');
    setReviewError(null);
    try {
      const bytes = await downloadSessionSummaryPdf(recordingId, draftId, revision);
      const draftCode = draftId.replace(/^sha256:/, '').replace(/[^a-zA-Z0-9-]/g, '').slice(0, 12);
      await shareSummaryPdf(bytes, `moodi-summary-${recordingId}-${draftCode}-r${revision}.pdf`);
      setExportedHere({ draftId, revision });
      await library.markSummaryExported(recording, draftId, revision).catch(() => undefined);
    } catch (error) {
      if (error instanceof MoodiApiError && error.status === 409) setSummaryConflict(true);
      setReviewError(error instanceof Error ? error.message : 'Couldn’t download the summary PDF.');
    } finally {
      summaryInFlight.current = false;
      setSummaryOperation(null);
    }
  }

  if (transcriptOpen) {
    return <SessionReviewLayout navigation={initialTranscriptOpen ? navigation :
      <SessionBack label="Session review" onPress={() => setTranscriptOpen(false)} />}>
      <Text accessibilityRole="header" style={styles.title}>Transcript</Text>
      {transcript}
    </SessionReviewLayout>;
  }

  if (editing && insights && draftId && reviewRequest && !processing && !failed) {
    return <SessionInsightsEditor insights={{ ...insights, draft_id: draftId }} review={review}
      layout={(content, footer) => <SessionReviewLayout navigation={navigation} avoidKeyboard footer={footer}>{content}</SessionReviewLayout>}
      onCancel={closeEditor} onDirtyChange={setEditorDirty}
      onSave={async request => {
        try {
          await library.saveInsightsReview(recording, request);
          setReviewError(null);
          closeEditor();
        } catch (error) {
          if (error instanceof MoodiApiError && error.status === 409) setSummaryConflict(true);
          throw error;
        }
      }} />;
  }

  if (selected && actionsReady && !processing && !failed) {
    const setup = {
      recordingId, draftId, sourceVersion,
      onResolved: closeAction,
      layout: (content: ReactNode, footer?: ReactNode) => <>
        <View style={sourceOpen ? styles.hidden : styles.fill}>
          <SessionReviewLayout footer={footer} navigation={<SessionBack label="Session review" onPress={closeAction} />}>
            <Text style={styles.meta}>Action {candidates.indexOf(selected) + 1} of {candidates.length}</Text>
            {content}
          </SessionReviewLayout>
        </View>
        {sourceOpen ? <SessionReviewLayout navigation={
          <SessionBack label={states[selected.id]?.approvedTitle ?? actionTitle(selected)} onPress={() => setSourceId(undefined)} />}>
          <Text accessibilityRole="header" style={styles.title}>Transcript</Text>
          {transcript}
        </SessionReviewLayout> : null}
      </>,
    };
    const updateStatus = (status: ActionState, approvedTitle?: string) => {
      if (!isActionResolved(status)) return;
      setStates(previous => {
        const state = previous[selected.id];
        if (state?.status === status && state.approvedTitle === approvedTitle) return previous;
        return { ...previous, [selected.id]: { ...state, status, approvedTitle } };
      });
    };
    const onViewSource = () => setSourceId(selected.id);
    if (selected.type === 'record_mood') return <RecordMoodSetupCard key={selected.id} {...setup}
      candidate={selected} onSessionStateChange={updateStatus}
      onViewSource={selected.source_ids.length ? onViewSource : undefined} />;
    if (selected.type === 'practise_relaxation_breathing') return <PracticeSetupCard key={selected.id} {...setup}
      candidate={selected} onStatusChange={updateStatus} onViewSource={onViewSource} />;
    if (selected.type === 'todo') return <TodoSetupCard key={`${draftId}:${selected.id}`} {...setup}
      candidate={selected} sessionDate={insights?.session_date} fictional={Boolean(recording.demoCase)}
      onStatusChange={updateStatus} onViewSource={onViewSource} />;
    return <ActivitySetupCard key={selected.id} {...setup}
      candidate={selected} onStatusChange={updateStatus} onViewSource={onViewSource} />;
  }

  const date = sessionDate(recording).toLocaleDateString(undefined, { dateStyle: 'full' });
  const time = new Date(recording.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const sections = review ? review.sections.map(section => ({
    key: section.key, heading: section.heading,
    bullets: section.items.flatMap(item => item.disposition !== 'removed' && item.displayed_text ? [item.displayed_text] : []),
  })) : insights?.result.sections.map(section => ({
    key: section.key, heading: section.heading, bullets: section.bullets.map(item => item.text),
  })) ?? [];
  const visibleSections = sections.filter(section => section.bullets.length);
  const canFinish = !processing && !failed && insights && !limited &&
    (missingServerRecording || (summaryReviewed && (!candidates.length || confirmed)));
  const shareLabel = therapistReview?.status === 'pending' ? 'Review link' : 'Share with therapist';
  const footer = canFinish ? <View style={styles.footerActions}>
    {canShare ? <View style={styles.shareAction}>
      <Button secondary label={shareLabel} disabled={therapist.checking || summaryBusy}
        onPress={() => setShareOpen(true)} />
    </View> : null}
    <View style={[styles.doneAction, !canShare && styles.shareAction]}>
      <Button label="Done" onPress={onClose} />
    </View>
  </View> : undefined;
  const reviewOptions = decisionSaved && matchingReview && therapistReview?.link_active
    ? <Button variant="tertiary" label="Manage review link" onPress={() => setShareOpen(true)} /> : null;

  async function confirmEmptyPlan() {
    if (!shareRecordingId || !draftId || !sourceVersion || confirmingEmpty) return;
    setConfirmingEmpty(true);
    setConfirmationError(false);
    try {
      await confirmActionReviews(shareRecordingId, draftId, sourceVersion, { confirmEmpty: true });
      therapist.refresh();
    } catch {
      setConfirmationError(true);
    } finally {
      setConfirmingEmpty(false);
    }
  }

  return <>
    <SessionReviewLayout footer={footer} scrollRef={scroll} navigation={<>
    {navigation}
    {hasSessionTranscript(recording) ? <Button variant="tertiary" label="View transcript" onPress={() => setTranscriptOpen(true)} /> : null}
  </>}>
    <View style={styles.header}>
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={styles.title}>Session review</Text>
        <SessionStatusBadge stage={stage} announce />
      </View>
      <Text style={typography.secondary}>{date}</Text>
      {!recording.demoCase ? <Text style={styles.meta}>{time} · {formatDuration(recording.durationMs)}</Text> : null}
      {showActions ? <View style={styles.jump}>
        <Button variant="tertiary" label={confirmed ? 'View actions' : 'Review actions'} onPress={jumpToActions}
          icon={<SymbolView name={{ ios: 'arrow.down', android: 'arrow_downward', web: 'arrow_downward' }}
            size={16} tintColor={theme.colors.accent} />} />
      </View> : null}
    </View>

    {processing || failed ? <View style={styles.status} aria-live="polite">
      <View style={styles.row}>
        {processing ? <ActivityIndicator color={theme.colors.accent} /> : null}
        <View style={styles.copy}>
          <Text style={styles.label}>{recovery?.title ?? (failed ? 'Processing stopped' : 'Preparing session insights…')}</Text>
          <Text style={styles.meta}>{recovery?.message ?? processingMessage}</Text>
        </View>
      </View>
      {recovery?.action === 'record' ?
        <Button label="Record again" disabled={recordingBusy} onPress={onRecordAgain} />
      : failed ? <Button secondary label={retryProcessingLabel} disabled={recordingBusy}
        onPress={() => library.generateInsights(recording)} /> : null}
    </View> : null}

    {insights ? <>
      <View style={styles.group}>
        <View style={styles.heading}>
          <View style={styles.copy}>
            <Text accessibilityRole="header" style={typography.heading}>Session summary</Text>
            {!limited ? <Text style={styles.meta}>{summaryReviewed ? 'Reviewed · ' : ''}Revision {revision}</Text> : null}
          </View>
          {!processing && !failed && reviewRequest ? <Button variant="tertiary" label="Edit summary"
            disabled={summaryBusy || summaryConflict} onPress={() => setEditing(true)} /> : null}
        </View>
        <View style={styles.reading}>
          {insights.result.coverage_note ? <Text style={[styles.meta, styles.coverage]}>{insights.result.coverage_note}</Text> : null}
          {limited ? <Text style={typography.body}>There wasn’t enough recorded information for a reliable summary.</Text> :
            visibleSections.map((section, index) => <SummaryPoints key={`${revision}:${section.key}`}
              first={index === 0} collapsible={summaryFolds(visibleSections)} heading={section.heading} bullets={section.bullets} />)}
          {!limited && !visibleSections.length ? <Text style={typography.body}>No summary points are available.</Text> : null}
        </View>
        {summaryAvailable && !processing && !failed ? <View style={styles.summaryControls}>
          {!summaryReviewed ? <Button label={summaryOperation === 'review' ? 'Saving…' : 'Mark summary reviewed'}
            disabled={summaryBusy || summaryConflict} onPress={() => void markReviewed()} /> : null}
          {(!shareRecordingId || therapist.review === null) ? <Button variant="tertiary" label={summaryOperation === 'pdf' ? 'Preparing PDF…' :
            exported || (exportedHere?.draftId === draftId && exportedHere?.revision === revision)
              ? 'Download PDF again' : 'Download summary PDF'}
            disabled={summaryBusy || summaryConflict} onPress={() => void exportPdf()} /> : null}
          {reviewError ? <Text accessibilityRole="alert" style={typography.error}>{reviewError}</Text> : null}
          {summaryConflict ? <Button secondary label="Reload latest summary" disabled={refreshingSummary}
            onPress={() => { setReviewError(null); setSummaryRefresh(value => value + 1); }} /> : null}
        </View> : null}
      </View>
      {showActions ? <View style={styles.group} onLayout={event => {
        actionsOffset.current = event.nativeEvent.layout.y;
        if (returnToActions.current) {
          returnToActions.current = false;
          jumpToActions();
        }
      }}>
        <View ref={actionsAnchor} tabIndex={-1} style={styles.heading}>
          <Text accessibilityRole="header" style={[typography.heading, styles.copy]}>
            {missingServerRecording ? 'Action reviews unavailable' : 'Action plan'}
          </Text>
          {actionsReady && pending.length ? <Text style={styles.meta}>{pending.length} pending</Text> : null}
        </View>
        <Card>
          {candidates.map((candidate, index) => {
            const state = states[candidate.id]?.status;
            const title = states[candidate.id]?.approvedTitle ?? actionTitle(candidate);
            const resolved = isActionResolved(state);
            const detail = [actionTiming(candidate, states[candidate.id]?.schedule),
              candidate.type === 'practise_relaxation_breathing' && candidate.duration_minutes != null ? `${candidate.duration_minutes} min` : null]
              .filter(Boolean).join(' · ') || (candidate.type === 'record_mood' ? measurementLabels(candidate.what_to_record ?? ['mood']) : '');
            const canEditTask = candidate.type !== 'record_mood' && state === 'active';
            const label = state === 'not_added' ? 'Skipped' : state === 'linked_existing' ? 'Already in Actions' :
              state === 'already_active' ? 'Already active · Review ›' :
              canEditTask ? 'Added · Edit' : resolved ? 'Added' : 'Review ›';
            const row = <View style={[styles.row, styles.actionRow, index > 0 && styles.divider]}>
              <ActionIcon kind={candidateKinds[candidate.type]} />
              <View style={styles.copy}>
                <Text style={styles.label}>{title}</Text>
                {detail ? <Text style={styles.meta}>{detail}</Text> : null}
              </View>
              {actionsReady ? <Text style={styles.actionStatus}>{label}</Text> : null}
            </View>;
            return !actionsReady || (resolved && !canEditTask) ? <View key={candidate.id}>{row}</View> :
              <Pressable key={candidate.id} accessibilityRole="button" accessibilityLabel={
                state === 'already_active' ? `Review ${title}, already active` : `Review ${title}`}
                onPress={() => setSelectedId(candidate.id)}>{row}</Pressable>;
          })}
        </Card>
        {!actionsReady && recordingId && draftId && !loadError ? <ActivityIndicator color={theme.colors.accent} accessibilityLabel="Loading action reviews" /> : null}
        {missingServerRecording ? <Card>
          <Text accessibilityRole="alert" style={typography.body}>
            {recording.demoCase ? 'The local server copy is missing. Reload the fictional transcript to create a new summary.' : 'This session’s server copy is missing. Reprocess the saved audio to create a new summary and action review.'}
          </Text>
          <Button secondary label={recording.demoCase ? 'Reload demo transcript' : 'Reprocess saved recording'} disabled={library.hasActiveSession || library.isBusy}
            onPress={() => library.generateInsights(recording, { reupload: true })} />
        </Card> : null}
        {loadError === 'retry' ? <Button secondary label="Retry loading action reviews" onPress={() => {
          setLoadError(null);
          setLoadAttempt(value => value + 1);
        }} /> : null}
        {confirmationError ? <>
          <Text accessibilityRole="alert" style={typography.error}>Couldn’t finish saving the action review.</Text>
          <Button secondary label="Retry saving action review" onPress={() => setConfirmationError(false)} />
        </> : null}
      </View> : null}

      {therapistReview?.blocker === 'private_text' ? <Text style={typography.secondary}>
        Only the fictional sample wording can be shared.
      </Text> : matchingReview && therapistReview?.status === 'rejected' ? <Text style={typography.secondary}>
        Update the summary or plan before sharing again.
      </Text> : null}
      {therapistReview?.blocker === 'actions' && summaryReviewed && !candidates.length ? <>
        {confirmationError ? <Text accessibilityRole="alert" style={typography.error}>Couldn’t confirm the action plan.</Text> : null}
        <Button secondary label="Confirm no actions" disabled={confirmingEmpty || therapist.checking}
          onPress={() => void confirmEmptyPlan()} />
      </> : null}
      {shareRecordingId && therapist.error ? <View style={styles.divider}>
        <Text accessibilityRole="alert" style={typography.error}>{therapist.error}</Text>
        <Button variant="tertiary" label="Refresh review status" disabled={therapist.checking} onPress={therapist.refresh} />
      </View> : null}

      {insights.result.review_flags.some(flag => flag.code === 'missing_action_detail' &&
        flag.detail.startsWith('An activity action was omitted')) ?
        <Text style={typography.body}>An activity couldn’t be verified. Check the transcript if you expected it here.</Text> : null}
    </> : null}
    {recordingDetails(reviewOptions)}
    </SessionReviewLayout>
    {shareRecordingId ? <TherapistSharePanel key={`${shareRecordingId}:${draftId}:${revision}`}
      open={shareOpen} recordingId={shareRecordingId} stage={stage} review={matchingReview ? therapistReview : undefined}
      canShare={canShare} checking={therapist.checking || summaryBusy} refresh={therapist.refresh}
      update={therapist.update} onClose={() => setShareOpen(false)} /> : null}
  </>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: 'none' },
  header: { gap: theme.spacing.tiny },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.small },
  footerActions: { flexDirection: 'row', alignItems: 'stretch', gap: theme.spacing.small },
  shareAction: { flex: 1, justifyContent: 'center' },
  doneAction: { minWidth: 76, justifyContent: 'center' },
  title: typography.detail,
  meta: typography.caption,
  label: typography.card,
  copy: { flex: 1 },
  group: { gap: theme.spacing.compact },
  jump: { alignSelf: 'flex-start' },
  reading: { paddingHorizontal: theme.spacing.medium, paddingVertical: theme.spacing.small,
    backgroundColor: theme.colors.surface, borderRadius: theme.radius.card, borderWidth: 1, borderColor: theme.colors.line },
  coverage: { backgroundColor: theme.colors.soft, borderLeftWidth: 2, borderLeftColor: theme.colors.accent, padding: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actionRow: { minHeight: 44 },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: 12 },
  status: { gap: 10, borderRadius: theme.radius.button, padding: 14, backgroundColor: theme.colors.soft },
  summaryControls: { gap: theme.spacing.tiny },
  actionStatus: { ...theme.type.secondary, color: theme.colors.accent, fontWeight: '600', maxWidth: '43%' },
});
