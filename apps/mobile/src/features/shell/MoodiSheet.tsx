import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { theme } from '@/ui/theme';
import { Button } from '@/ui/components';
import { MoodiWave } from '@/ui/MoodiWave';
import { ActivityActionFlow } from '../actions/ActivityActionFlow';
import { BreatheWithMoodi, type BreathingGuide } from '../actions/BreatheWithMoodi';
import { GuidedActionLoading } from '../actions/GuidedActionUI';
import { MoodEntryWizard } from '../actions/MoodEntryWizard';
import { PendingCheckIns, usePendingCheckIns } from '../actions/PendingCheckIns';
import { PracticeActionFlow } from '../actions/PracticeActionFlow';
import { TodoCheckIn } from '../actions/TodoCheckIn';
import { formatDuration, recordingHandoffState, sortedSessions } from '../journey/sessionPresentation';
import { isSessionStarting } from '../journey/upcomingSessionDateTime';
import { useUpcomingSessionSchedule } from '../journey/useUpcomingSessionSchedule';
import { RecordingConsentPrompt } from '../recordings/RecordingConsentPrompt';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { recordingRecovery } from '../recordings/recordingRecovery';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';
import { offersCheckIns } from './launcherChoice';
import { useMoodiPanel } from './MoodiPanel';
import { getRatingAction, invalidateActionReads, listActions } from '../actions/actionsApi';
import { isTodoAction } from '../actions/todoTypes';
import { WaveChat } from './WaveChat';
import type { WaveReply } from './useWaveConversation';
import { RecordingHandoff } from './RecordingHandoff';
import { RecordingWaveform } from './RecordingWaveform';
import type { MoodiDockMotion } from './useMoodiDockMotion';

export function MoodiSheet({ motion }: { motion: MoodiDockMotion }) {
  const { practiceSession, setPracticeStep, finishCheckIn, finishing, practiceSaved, open, setOpen, openRecordingPrompt,
    recordingRequested, setRecordingRequested, checkInUntouched, entryVersion, moodSession, activityActionId, activityReminderDay, setActivityStep,
    todoAction, todoOccurrenceDate, clearPanelFlow, todoSaved, moodOpening, moodOpenError, activityConversation,
    refreshActions, waveConversation, openActivityCheckIn, openPracticeCheckIn, openMoodCheckIn, openTodoAction } = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const router = useRouter();
  async function handleWaveReply(reply: WaveReply) {
    if (reply.changed) { invalidateActionReads(); refreshActions(); }
    const id = reply.action_id;
    switch (reply.destination) {
      case 'recording': openRecordingPrompt(); break;
      case 'brief':
        setOpen(false);
        router.push({ pathname: '/journey/pre-session-insights', params: { fromWave: '1' } });
        break;
      case 'reminders':
        setOpen(false);
        router.push('/settings/reminders');
        break;
      case 'review': {
        const latest = sortedSessions(library.recordings)[0];
        setOpen(false);
        if (latest) router.push({ pathname: '/session/[id]', params: { id: latest.id, fromMoodi: '1' } });
        else router.push('/journey');
        break;
      }
      case 'activity': if (id) openActivityCheckIn(id); break;
      case 'practice': if (id) openPracticeCheckIn(id); break;
      case 'mood': if (id) await openMoodCheckIn({ action: await getRatingAction(id) }); break;
      case 'todo': {
        const action = (await listActions()).find(item => item.id === id);
        if (action && isTodoAction(action)) await openTodoAction(action);
        break;
      }
    }
  }
  const { finishedRecordingId, recordingSaveFailed } = library;
  const [refreshes, setRefreshes] = useState(0);
  const pending = usePendingCheckIns(entryVersion + refreshes);
  const nextSession = useUpcomingSessionSchedule();
  const { dock, insets, present, progress } = motion;
  const [laneWidth, setLaneWidth] = useState<number>(theme.control.launcher);
  const [newRecordingForId, setNewRecordingForId] = useState<string | null>(null);
  const [breathingGuide, setBreathingGuide] = useState<BreathingGuide | null>(null);
  const guide = open ? breathingGuide : null;
  // Defer teardown until the reverse motion ends. A save can also resolve while minimized.
  useEffect(() => {
    if (!present && (finishing || todoAction || checkInUntouched || moodOpenError)) clearPanelFlow();
  }, [checkInUntouched, clearPanelFlow, finishing, moodOpenError, present, todoAction]);
  useEffect(() => {
    if (!present) setRecordingRequested(false);
  }, [present, setRecordingRequested]);
  if (!present && newRecordingForId !== null) setNewRecordingForId(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [waveformProgress] = useState(() => new Animated.Value(0));
  const active = library.hasActiveSession || library.isBusy;
  const showRecordingControls = library.hasActiveSession && !library.isStarting;
  const finishedRecording = library.recordings.find(recording => recording.id === finishedRecordingId);
  const showHandoff = library.isStopping || (!active && Boolean(finishedRecording) && newRecordingForId !== finishedRecordingId);
  const canStartAnother = showHandoff && !active && finishedRecording && recordingRecovery(finishedRecording)?.action !== 'record' &&
    !(finishedRecording.demoCase && recordingHandoffState(finishedRecording) === 'processing');
  const startAnother = () => { setRecordingRequested(true); setNewRecordingForId(finishedRecordingId); };
  const checkInOpen = Boolean(practiceSession || moodSession || activityActionId || todoAction || moodOpening);
  const showWave = waveConversation.available && !active && !showHandoff && !moodOpening && !moodOpenError;
  const showCheckIns = !activityConversation && !recordingRequested && !checkInOpen && !active && !showHandoff && (pending.loading || pending.count > 0);
  function openMoodi() {
    void waveConversation.refreshAvailability();
    if (active) { openRecordingPrompt(); return; }
    setRecordingRequested(!offersCheckIns({
      waiting: pending.count, loading: pending.loading,
      sessionStarting: isSessionStarting(nextSession.schedule ?? null, new Date()),
    }));
    // Whatever changed since the last look is ready for the next one.
    setRefreshes(value => value + 1);
    nextSession.retry();
    setOpen(true);
  }
  const recordingStatus = library.isStopping ? 'Saving your recording…'
    : library.isTransitioning ? (library.isPaused ? 'Resuming recording…' : 'Pausing recording…')
      : library.isPaused ? 'Recording paused' : 'Recording in progress';
  const recordedDuration = formatDuration(library.durationMs).padStart(5, '0');
  const launcherLabel = open ? 'Minimize Moodi'
    : showHandoff ? 'Open recording update in Moodi'
      : showRecordingControls ? `Open recording controls, ${recordingStatus}`
      : active ? 'Open recording controls' : 'Ask Moodi';
  useRecordingAnnouncement(open && showRecordingControls && !showHandoff ? recordingStatus : null);
  const errorMessage = library.error ? <Text accessibilityRole="alert" aria-live="assertive" style={styles.copy}>{library.error}</Text> : null;
  const launcher = useRef<ComponentRef<typeof Pressable>>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const overlay = useRef<ComponentRef<typeof View>>(null);
  const layer = useRef<ComponentRef<typeof View>>(null);
  useLayoutEffect(() => {
    // The breathing guide covers the sheet, so keep Tab and screen readers out of what is behind it.
    if (Platform.OS === 'web' && layer.current) (layer.current as unknown as HTMLElement).inert = Boolean(guide);
  }, [guide]);
  useLayoutEffect(() => {
    if (Platform.OS !== 'web') return;
    if (open) {
      const focused = document.activeElement;
      trigger.current = focused instanceof HTMLElement && focused !== document.body ? focused : null;
      launcher.current?.focus();
    }
  }, [open]);
  useEffect(() => {
    if (Platform.OS !== 'web' || present) return;
    const previous = trigger.current;
    trigger.current = null;
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  }, [present]);
  useEffect(() => {
    // A chosen row leaves with the list. Keep keyboard focus on the sheet instead of dropping it to the page.
    if (Platform.OS === 'web' && open && document.activeElement === document.body) launcher.current?.focus();
  }, [checkInOpen, guide, open, showCheckIns]);
  const closePanel = useCallback(() => {
    Keyboard.dismiss();
    setOpen(false);
    if (Platform.OS === 'web') launcher.current?.focus();
  }, [setOpen]);
  // Escape and Android Back leave the breathing guide first, then the sheet.
  const dismiss = useCallback(() => {
    if (guide) guide.onClose(); else closePanel();
  }, [closePanel, guide]);
  useFocusEffect(useCallback(() => {
    if (!open) return;
    if (Platform.OS === 'android') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => { dismiss(); return true; });
      return () => back.remove();
    }
    if (Platform.OS !== 'web') return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      // TextInput consumes key events during bubbling. Let a nested modal own its own Escape.
      const root = overlay.current as unknown as HTMLElement | null;
      if (event.target instanceof Node && event.target !== document.body && !root?.contains(event.target)) return;
      event.preventDefault();
      dismiss();
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [dismiss, open]));
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', event => setKeyboardHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => {
    if (recordingSaveFailed) openRecordingPrompt();
  }, [openRecordingPrompt, recordingSaveFailed]);
  const translateX = motion.glide.interpolate({ inputRange: [0, 1], outputRange: [0, dock.launcherShift(laneWidth)] });
  const backgroundColor = showRecordingControls ? theme.colors.panelAccent : progress.interpolate({
    inputRange: [0, 1], outputRange: [theme.colors.panel, theme.colors.panelAccent],
  });
  return <View ref={overlay} pointerEvents="box-none" style={StyleSheet.absoluteFill} accessibilityViewIsModal={present}>
    {present ? <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, { opacity: progress }]}>
      <Pressable accessible={false} tabIndex={-1} onPress={closePanel} style={StyleSheet.absoluteFill} />
    </Animated.View> : null}
    <View ref={layer} pointerEvents="box-none" accessibilityElementsHidden={Boolean(guide)}
      importantForAccessibility={guide ? 'no-hide-descendants' : 'auto'} onLayout={event => setLaneWidth(event.nativeEvent.layout.width)}
      style={[styles.layer, {
        left: dock.inset + insets.left, right: dock.inset + insets.right, top: insets.top + theme.spacing.small,
        bottom: Math.max(dock.launcherBottom, keyboardHeight + theme.spacing.small),
      }]}>
      <Animated.View pointerEvents={open ? 'auto' : 'none'} style={[styles.panelReveal, motion.sheet, !present && styles.hidden]}>
        {practiceSession ? <View style={styles.guidedPanel}>
          <PracticeActionFlow key={`${practiceSession.actionId}:${practiceSession.attemptId ?? practiceSession.reminderDay?.local_date ?? 'new'}`}
            actionId={practiceSession.actionId} initialAttemptId={practiceSession.attemptId} reminderDay={practiceSession.reminderDay}
            onClose={finishCheckIn} onSaved={practiceSaved} onStepChange={setPracticeStep} onBreathe={setBreathingGuide} />
        </View> : moodSession ? <View style={styles.guidedPanel}>
          <MoodEntryWizard key={moodSession.draft?.id ?? moodSession.action.id} action={moodSession.action} draft={moodSession.draft!} onClose={finishCheckIn} />
        </View> : activityActionId ? <View style={styles.guidedPanel}>
          <ActivityActionFlow key={`${activityActionId}:${activityReminderDay?.local_date ?? "new"}`} actionId={activityActionId} reminderDay={activityReminderDay}
            onClose={finishCheckIn} onSaved={refreshActions} onStepChange={setActivityStep} />
        </View> : todoAction ? <View style={[styles.panel, styles.todoPanel]}>
          <TodoCheckIn key={todoAction.id + (todoOccurrenceDate ?? "")} action={todoAction} occurrenceDate={todoOccurrenceDate} onSaved={todoSaved} />
        </View> : present ? <View style={styles.panel}>
            <ScrollView key={showCheckIns ? 'check-ins' : 'recording'} style={styles.scroller} contentContainerStyle={styles.panelContent} keyboardShouldPersistTaps="handled">
              {moodOpening ? <Text accessibilityLiveRegion="polite" style={styles.copy}>Opening your check-in…</Text> : null}
              {moodOpenError ? <Text accessibilityRole="alert" style={styles.copy}>{moodOpenError}</Text> : null}
              {recordingSaveFailed ? errorMessage : null}
              {showHandoff ? <RecordingHandoff recording={finishedRecording} onRecordAgain={startAnother} reduceMotion={motion.reduceMotion} /> : showRecordingControls ? <>
                <Text accessibilityRole="header" aria-live="polite" style={styles.recordingStatus}>{recordingStatus}</Text>
                <View style={styles.callCard}>
                  <RecordingWaveform progress={waveformProgress} animating={library.isRecording && !motion.reduceMotion} />
                  <Text accessibilityLabel={`Recorded duration ${recordedDuration}`} style={styles.timer}>{recordedDuration}</Text>
                </View>
              </> : showCheckIns ? <>
                <Text accessibilityRole="header" style={styles.question}>What would you like to do?</Text>
                {pending.loading ? <GuidedActionLoading label="Loading your check-ins" /> :
                  <View style={styles.checkIns}><PendingCheckIns agent pending={pending} /></View>}
              </> : !moodOpening && !activityConversation ? <RecordingConsentPrompt
                onDismiss={pending.count ? () => setRecordingRequested(false) : undefined} /> : null}
              {canStartAnother ? <Pressable accessibilityRole="button" onPress={startAnother} style={styles.newRecording}>
                <Text style={styles.link}>{finishedRecording.demoCase ? 'New session' : 'New recording'}</Text>
              </Pressable> : null}
              {!recordingSaveFailed ? errorMessage : null}
            </ScrollView>
            {showWave && <WaveChat conversation={waveConversation} onReply={handleWaveReply} />}
            {showCheckIns ? <View style={styles.checkInFooter}>
              <Button agent secondary label="Record a session" onPress={() => setRecordingRequested(true)} />
            </View> : null}
            {showRecordingControls ? <View style={styles.recordingFooter}>
              <Pressable accessibilityRole="button" accessibilityLabel={library.isPaused ? 'Resume recording' : 'Pause recording'}
                disabled={library.isBusy} onPress={() => void (library.isPaused ? library.resumeRecording() : library.pauseRecording())}
                style={({ pressed }) => [styles.recordingButton, styles.pauseButton, (pressed || library.isBusy) && styles.pressed]}>
                <Text style={styles.pauseText}>{library.isPaused ? 'Resume' : 'Pause'}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="End recording" disabled={library.isBusy} onPress={library.stopRecording}
                style={({ pressed }) => [styles.recordingButton, styles.endButton, (pressed || library.isBusy) && styles.pressed]}>
                <Text style={styles.endText}>{library.isStopping ? 'Saving…' : 'End recording'}</Text>
              </Pressable>
            </View> : null}
          </View> : null}
      </Animated.View>
      <Animated.View style={[styles.launcher, { backgroundColor, transform: [{ translateX }] }]}>
        <Pressable ref={launcher} accessibilityRole="button" accessibilityLabel={launcherLabel}
          aria-expanded={open} disabled={finishing} onPress={open ? closePanel : openMoodi}
          style={styles.launcherButton}>
          <MoodiWave color={motion.darkWave || showRecordingControls ? theme.colors.panelInk : theme.colors.panelAccent} />
          {library.isRecording ? <View style={styles.recordingIndicator} /> : null}
          {library.isPaused ? <View aria-hidden style={styles.pausedIndicator}>
            <View style={styles.pauseBar} />
            <View style={styles.pauseBar} />
          </View> : null}
        </Pressable>
      </Animated.View>
    </View>
    {guide ? <BreatheWithMoodi {...guide} reduceMotion={motion.reduceMotion} /> : null}
  </View>;
}
const styles = StyleSheet.create({
  backdrop: { backgroundColor: theme.colors.scrim },
  layer: { position: 'absolute', gap: theme.spacing.compact, justifyContent: 'flex-end', alignItems: 'flex-end' },
  panelReveal: { alignSelf: 'center', justifyContent: 'flex-end', width: '100%', maxWidth: 420, flexShrink: 1, minHeight: 0 },
  panel: { backgroundColor: theme.colors.panel, borderRadius: theme.radius.sheet, padding: theme.spacing.medium,
    paddingBottom: theme.spacing.small, width: '100%', flexShrink: 1, minHeight: 0,
    borderWidth: 1, borderColor: theme.colors.panelLine, shadowColor: theme.colors.ink, shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22, shadowRadius: 16, elevation: 10 },
  // Sized by its step. No minimum here: with the keyboard up on a small phone it must still fit between them.
  guidedPanel: { flexShrink: 1, minHeight: 0, backgroundColor: theme.colors.panel, borderRadius: theme.radius.sheet,
    width: '100%', overflow: 'hidden', borderWidth: 1, borderColor: theme.colors.panelLine,
    shadowColor: theme.colors.ink, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.22, shadowRadius: 16, elevation: 10 },
  scroller: { flexGrow: 0, flexShrink: 1 },
  todoPanel: { padding: 0, paddingBottom: 0 },
  hidden: { display: 'none' },
  link: { ...theme.type.label, color: theme.colors.panelAccent },
  newRecording: { minHeight: theme.control.target, justifyContent: 'center', alignItems: 'center' },
  panelContent: { gap: theme.spacing.compact, paddingBottom: theme.spacing.small },
  question: { ...theme.type.detail, color: theme.colors.panelText },
  checkIns: { gap: theme.spacing.small },
  checkInFooter: { paddingTop: theme.spacing.small, paddingBottom: theme.spacing.small },
  recordingStatus: { ...theme.type.detail, color: theme.colors.panelText },
  copy: { ...theme.type.secondary, color: theme.colors.panelMuted },
  callCard: { backgroundColor: '#332E40', borderWidth: 1, borderColor: '#4A4259', borderRadius: 16,
    alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  timer: { color: theme.colors.panelAccent, fontSize: 46, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 1 },
  recordingFooter: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'stretch', gap: 8, paddingTop: 12 },
  recordingButton: { minWidth: 44, minHeight: 48, flexShrink: 1, borderRadius: 12,
    paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  pauseButton: { flexBasis: 88, borderWidth: 1, borderColor: '#51495E' },
  pauseText: { color: theme.colors.panelText, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  endButton: { flexBasis: 138, backgroundColor: theme.colors.panelAccent },
  endText: { color: '#282038', fontSize: 15, fontWeight: '700', textAlign: 'center' },
  pressed: { opacity: 0.65 },
  launcher: { width: theme.control.launcher, height: theme.control.launcher, borderRadius: theme.radius.pill, backgroundColor: theme.colors.panel,
    alignItems: 'center', justifyContent: 'center', shadowColor: '#19151F', shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22, shadowRadius: 12, elevation: 7 },
  launcherButton: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center',
    borderRadius: theme.radius.pill },
  recordingIndicator: { position: 'absolute', top: 1, right: 1, width: 11, height: 11, borderRadius: 6,
    backgroundColor: '#77C5A0', borderWidth: 2, borderColor: theme.colors.panel },
  pausedIndicator: { position: 'absolute', top: 1, right: 1, width: 16, height: 16, borderRadius: 8,
    backgroundColor: '#33254B', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  pauseBar: { width: 2, height: 7, borderRadius: 1, backgroundColor: '#F0E9FF' },
});
