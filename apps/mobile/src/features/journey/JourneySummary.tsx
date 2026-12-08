import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, BackHandler, Platform, Pressable, StyleSheet, Text, View, type ScrollView } from 'react-native';
import { usePreventRemove } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Button, Card, typography } from '@/ui/components';
import { MoodiWave } from '@/ui/MoodiWave';
import { PracticeIcon } from '@/ui/PracticeIcon';
import { theme } from '@/ui/theme';
import { Alert } from '@/ui/alert';
import { ActivitySetupCard } from '../actions/ActivitySetupCard';
import { PracticeSetupCard } from '../actions/PracticeSetupCard';
import { RecordMoodSetupCard, type RecordMoodSessionState } from '../actions/RecordMoodSetupCard';
import {
  confirmActionReviews, getActionReviewConfirmation, getActivityCandidateResolution,
  getPracticeCandidateResolution, getRatingCandidateResolution, isMissingRecordingForActionReview,
} from '../actions/actionsApi';
import { measurementLabels } from '../actions/moodSetup';
import { practiceTitle } from '../actions/practiceFlowDomain';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { recordingRecovery, retryProcessingLabel } from '../recordings/recordingRecovery';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';
import { SessionInsightsEditor } from '../recordings/SessionInsightsEditor';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { SessionBack, SessionReviewLayout } from './SessionReviewLayout';
import { formatDuration, hasSessionTranscript, isProcessing, sessionDate, sessionProcessingMessage } from './sessionPresentation';
import { actionReviewComplete, activityCandidates, isActionResolved, reviewableActionCandidates, summaryReviewRequest } from './sessionReviewDomain';

type Candidate = ReturnType<typeof reviewableActionCandidates>[number];
type ActionState = RecordMoodSessionState;

function actionTitle(candidate: Candidate) {
  if (candidate.type === 'record_mood') return 'Record mood';
  if (candidate.type === 'practise_relaxation_breathing') return practiceTitle(candidate);
  return candidate.agreed_activity || 'Do an enjoyable activity';
}

export function JourneySummary({ recording, onClose, onRecordAgain, initialTranscriptOpen, initialActivityCandidateId, recordingDetails, transcript }: {
  recording: RecordingMetadata;
  onClose: () => void;
  onRecordAgain: () => void;
  initialTranscriptOpen: boolean;
  initialActivityCandidateId?: string;
  recordingDetails: ReactNode;
  transcript: ReactNode;
}) {
  const library = useSharedRecordingLibrary();
  const insights = recording.sessionInsights;
  const { backendRecordingId: recordingId } = recording;
  const draftId = insights?.draft_id;
  const sourceVersion = insights?.source_version;
  const review = recording.sessionInsightsReview?.draft_id === draftId &&
    recording.sessionInsightsReview?.source_version === sourceVersion ? recording.sessionInsightsReview : undefined;
  const candidates = useMemo(() => reviewableActionCandidates(insights), [insights]);
  const reviewRequest = summaryReviewRequest(insights);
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
  const [states, setStates] = useState<Record<string, ActionState>>({});
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<'retry' | 'missing_recording' | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [confirmed, setConfirmed] = useState(false);
  const [confirmationError, setConfirmationError] = useState(false);
  const [reviewError, setReviewError] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingReview = useRef(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const actionsAnchor = useRef<ComponentRef<typeof View>>(null);
  const actionsOffset = useRef(0);
  const returnToActions = useRef(false);

  const pending = candidates.filter(candidate => !isActionResolved(states[candidate.id]));
  const selected = candidates.find(candidate => candidate.id === selectedId);
  const sourceOpen = selected !== undefined && selected.id === sourceId;
  const actionsReady = Boolean(recordingId && draftId && loaded && !loadError);
  const missingServerRecording = loadError === 'missing_recording';
  const showActions = !processing && !failed && candidates.length > 0;
  const shouldConfirm = Boolean(showActions && actionsReady &&
    !pending.length && !confirmed && !confirmationError);
  useRecordingAnnouncement(transcriptOpen ? null : recovery?.message ?? (processing ? processingMessage : null));

  usePreventRemove(editing && editorDirty, ({ repeat }) => {
    Alert.alert('Discard changes?', 'Your unsaved summary edits will be lost.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', onPress: () => { setEditorDirty(false); repeat(); } },
    ]);
  });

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
      Promise.all(candidates.map(async candidate => {
        const result = await (candidate.type === 'record_mood' ? getRatingCandidateResolution(recordingId, candidate.id) :
          candidate.type === 'practise_relaxation_breathing' ? getPracticeCandidateResolution(recordingId, candidate.id) :
            getActivityCandidateResolution(recordingId, candidate.id));
        const state: ActionState = result.status === 'activated' ? 'active' :
          result.status === 'rejected' ? 'not_added' : result.status;
        return [candidate.id, state] as const;
      })),
    ]).then(([confirmation, resolutions]) => {
      if (!current) return;
      setLoadError(null);
      setConfirmed(actionReviewComplete(insights, confirmation));
      setStates(previous => Object.fromEntries(resolutions.map(([id, state]) =>
        [id, isActionResolved(previous[id]) ? previous[id] : state])));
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
    if (!reviewRequest || savingReview.current || review) return;
    savingReview.current = true;
    setSaving(true);
    setReviewError(false);
    try {
      await library.saveInsightsReview(recording, reviewRequest);
    } catch {
      setReviewError(true);
    } finally {
      savingReview.current = false;
      setSaving(false);
    }
  }

  if (transcriptOpen) {
    return <SessionReviewLayout>
      {!initialTranscriptOpen ? <SessionBack label="Session review" onPress={() => setTranscriptOpen(false)} /> : null}
      <Text accessibilityRole="header" style={styles.title}>Transcript</Text>
      {transcript}
    </SessionReviewLayout>;
  }

  if (editing && insights && draftId && reviewRequest && !processing && !failed) {
    return <SessionInsightsEditor insights={{ ...insights, draft_id: draftId }} review={review}
      layout={(content, footer) => <SessionReviewLayout avoidKeyboard footer={footer}>{content}</SessionReviewLayout>}
      onCancel={closeEditor} onDirtyChange={setEditorDirty} saveLabel={review ? 'Save summary changes' : 'Mark summary reviewed'}
      onSave={async request => {
        await library.saveInsightsReview(recording, request);
        setReviewError(false);
        closeEditor();
      }} />;
  }

  if (selected && actionsReady && !processing && !failed) {
    const setup = {
      recordingId, draftId, sourceVersion,
      onResolved: closeAction,
      layout: (content: ReactNode, footer?: ReactNode) => <>
        <View style={sourceOpen ? styles.hidden : styles.fill}>
          <SessionReviewLayout footer={footer}>
            <SessionBack label="Session review" onPress={closeAction} />
            <Text style={styles.meta}>Action {candidates.indexOf(selected) + 1} of {candidates.length}</Text>
            {content}
          </SessionReviewLayout>
        </View>
        {sourceOpen ? <SessionReviewLayout>
          <SessionBack label={actionTitle(selected)} onPress={() => setSourceId(undefined)} />
          <Text accessibilityRole="header" style={styles.title}>Transcript</Text>
          {transcript}
        </SessionReviewLayout> : null}
      </>,
    };
    const updateStatus = (status: ActionState) => {
      if (!isActionResolved(status)) return;
      setStates(previous => previous[selected.id] === status ? previous : { ...previous, [selected.id]: status });
    };
    const onViewSource = () => setSourceId(selected.id);
    if (selected.type === 'record_mood') return <RecordMoodSetupCard key={selected.id} {...setup}
      candidate={selected} onSessionStateChange={updateStatus} />;
    if (selected.type === 'practise_relaxation_breathing') return <PracticeSetupCard key={selected.id} {...setup}
      candidate={selected} onStatusChange={updateStatus} onViewSource={onViewSource} />;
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
  const footer = processing || failed || !insights || limited ? undefined :
    missingServerRecording ? <Button label="Done" onPress={onClose} /> :
    !review && reviewRequest ? <Button label={saving ? 'Saving…' : 'Mark summary reviewed'} disabled={saving}
      onPress={() => void markReviewed()} /> :
    !candidates.length || confirmed ? <Button label="Done" onPress={onClose} /> : undefined;

  return <SessionReviewLayout footer={footer} scrollRef={scroll}>
    <View style={styles.header}>
      <Text style={styles.meta}>{date}</Text>
      <Text accessibilityRole="header" style={styles.title}>Session review</Text>
      <Text style={styles.meta}>{time} · {formatDuration(recording.durationMs)}</Text>
    </View>
    {showActions || hasSessionTranscript(recording) || reviewRequest ? <View style={styles.tools}>
      {showActions ? <ReviewTool label="Review actions" onPress={jumpToActions} /> : null}
      {hasSessionTranscript(recording) ? <ReviewTool label="View transcript" onPress={() => setTranscriptOpen(true)} /> : null}
      {!processing && !failed && reviewRequest ? <ReviewTool label="Edit summary" disabled={saving}
        onPress={() => setEditing(true)} /> : null}
    </View> : null}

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
          <Text accessibilityRole="header" style={[typography.heading, styles.copy]}>Session summary</Text>
          <Text style={styles.badge}>{review ? 'Reviewed' : limited ? 'Limited summary' : 'Draft'}</Text>
        </View>
        <Card>
          {insights.result.coverage_note ? <Text style={[styles.meta, styles.coverage]}>{insights.result.coverage_note}</Text> : null}
          {limited ? <Text style={typography.body}>There wasn’t enough recorded information for a reliable summary.</Text> :
            visibleSections.map((section, index) => <View key={section.key} style={[styles.section, index > 0 && styles.divider]}>
              <Text accessibilityRole="header" style={styles.label}>{section.heading}</Text>
              {section.bullets.map((bullet, bulletIndex) => <View key={bulletIndex} style={styles.bullet}>
                <Text style={styles.actionStatus}>•</Text><Text selectable style={styles.bulletText}>{bullet}</Text>
              </View>)}
            </View>)}
          {!limited && !visibleSections.length ? <Text style={typography.body}>No summary points are available.</Text> : null}
        </Card>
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
            {missingServerRecording ? 'Action reviews unavailable' :
              actionsReady && !pending.length ? 'Actions reviewed' : 'Actions to review'}
          </Text>
          {actionsReady && pending.length ? <Text style={styles.meta}>{pending.length} pending</Text> : null}
        </View>
        <Card>
          {candidates.map((candidate, index) => {
            const state = states[candidate.id];
            const resolved = isActionResolved(state);
            const detail = [candidate.frequency, candidate.timing,
              candidate.type === 'practise_relaxation_breathing' && candidate.duration_minutes != null ? `${candidate.duration_minutes} min` : null]
              .filter(Boolean).join(' · ') || (candidate.type === 'record_mood' ? measurementLabels(candidate.what_to_record ?? ['mood']) : '');
            const label = state === 'not_added' ? 'Skipped' : state === 'linked_existing' ? 'Already in Actions' : resolved ? 'Added' : 'Review ›';
            const row = <View style={[styles.row, styles.actionRow, index > 0 && styles.divider]}>
              {candidate.type === 'practise_relaxation_breathing' ? <PracticeIcon /> :
                <View style={styles.icon}>{candidate.type === 'record_mood' ? <MoodiWave color={theme.colors.accent} width={20} /> :
                  <SymbolView name={{ ios: 'heart', android: 'favorite', web: 'favorite' }} size={20} tintColor={theme.colors.accent} />}</View>}
              <View style={styles.copy}>
                <Text style={styles.label}>{actionTitle(candidate)}</Text>
                {detail ? <Text style={styles.meta}>{detail}</Text> : null}
              </View>
              {actionsReady ? <Text style={styles.actionStatus}>{label}</Text> : null}
            </View>;
            return !actionsReady || resolved ? <View key={candidate.id}>{row}</View> :
              <Pressable key={candidate.id} accessibilityRole="button" accessibilityLabel={`Review ${actionTitle(candidate)}`}
                onPress={() => setSelectedId(candidate.id)}>{row}</Pressable>;
          })}
        </Card>
        {!actionsReady && recordingId && draftId && !loadError ? <ActivityIndicator color={theme.colors.accent} accessibilityLabel="Loading action reviews" /> : null}
        {missingServerRecording ? <Card>
          <Text accessibilityRole="alert" style={typography.body}>
            This session’s server copy is missing. Reprocess the saved audio to create a new summary and action review.
          </Text>
          <Button secondary label="Reprocess saved recording" disabled={library.hasActiveSession || library.isBusy}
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

      {insights.result.review_flags.some(flag => flag.code === 'missing_action_detail' &&
        flag.detail.startsWith('An activity action was omitted')) ?
        <Text style={typography.body}>An activity couldn’t be verified. Check the transcript if you expected it here.</Text> : null}
      {reviewError ? <Text accessibilityRole="alert" style={typography.error}>Couldn’t mark the summary as reviewed.</Text> : null}
    </> : null}
    {recordingDetails}
  </SessionReviewLayout>;
}

function ReviewTool({ label, disabled = false, onPress }: { label: string; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.tool, (pressed || disabled) && styles.dim]}>
    <Text style={styles.actionStatus}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  hidden: { display: 'none' },
  header: { gap: 4 },
  title: { color: theme.colors.ink, fontSize: 32, fontWeight: '800', letterSpacing: -1.1 },
  meta: { color: theme.colors.muted, fontSize: 13, lineHeight: 19 },
  label: { color: theme.colors.ink, fontSize: 15, fontWeight: '700' },
  copy: { flex: 1 },
  group: { gap: 10 },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tool: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderWidth: 1, borderColor: theme.colors.line, borderRadius: 12 },
  dim: { opacity: 0.65 },
  coverage: { backgroundColor: theme.colors.soft, borderLeftWidth: 2, borderLeftColor: theme.colors.accent, padding: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  actionRow: { minHeight: 44 },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: 12 },
  status: { gap: 10, borderRadius: theme.radius.button, padding: 14, backgroundColor: theme.colors.soft },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.soft },
  badge: { color: theme.colors.accent, backgroundColor: theme.colors.soft, fontSize: 12, fontWeight: '700', borderRadius: 7, padding: 6, overflow: 'hidden' },
  actionStatus: { color: theme.colors.accent, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  section: { gap: 6 },
  bullet: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bulletText: { flex: 1, color: theme.colors.ink, fontSize: 15, lineHeight: 22 },
});
