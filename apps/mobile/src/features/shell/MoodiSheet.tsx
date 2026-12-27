import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { ActivityActionFlow } from '../actions/ActivityActionFlow';
import { BreatheWithMoodi, type BreathingGuide } from '../actions/BreatheWithMoodi';
import { GuidedActionNavigation } from '../actions/GuidedActionUI';
import { MoodEntryWizard } from '../actions/MoodEntryWizard';
import { PracticeActionFlow } from '../actions/PracticeActionFlow';
import { TodoCheckIn } from '../actions/TodoCheckIn';
import { todoTitle } from '../actions/todoTypes';
import { formatDuration, recordingHandoffState } from '../journey/sessionPresentation';
import { RecordingConsentPrompt } from '../recordings/RecordingConsentPrompt';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { recordingRecovery } from '../recordings/recordingRecovery';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';
import { useMoodiPanel } from './MoodiPanel';
import { WaveChat } from './WaveChat';
import { useWaveTools } from './useWaveTools';
import { savedInstead, savedPracticeDraft, savedTodoReport } from './waveReceipt';
import type { WaveReply } from './waveConversation';
import { RecordingHandoff } from './RecordingHandoff';
import { RecordingWaveform } from './RecordingWaveform';
import type { MoodiDockMotion } from './useMoodiDockMotion';

export function MoodiSheet({ motion }: { motion: MoodiDockMotion }) {
  const { practiceSession, finishCheckIn, finishing, practiceSaved, open, setOpen, openRecordingPrompt,
    recordingRequested, setRecordingRequested, standaloneFolded, dismissCheckIn, resumeStandalone, moodSession,
    activityActionId, activityReminderDay, setActivityStep, todoAction, todoOccurrenceDate, clearPanelFlow, todoSaved,
    moodOpening, moodOpenError, chatTool, toolStarted, setToolStarted,
    refreshActions, waveConversation } = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const { finishedRecordingId, recordingSaveFailed } = library;
  const { dock, insets, present, progress } = motion;
  const [laneWidth, setLaneWidth] = useState<number>(theme.control.launcher);
  const [newRecordingForId, setNewRecordingForId] = useState<string | null>(null);
  const [toolsRequested, setToolsOpen] = useState(false);
  const [answering, setAnswering] = useState(false);
  const [lastToolShown, setLastToolShown] = useState<string | null>(null);
  const [breathingGuide, setBreathingGuide] = useState<BreathingGuide | null>(null);
  const todoReportDay = useRef('');
  const trackTodoReportDay = useCallback((day: string) => { todoReportDay.current = day; }, []);
  const practiceDraftId = useRef<string | null>(null);
  const trackPracticeDraft = useCallback((id: string | null) => { practiceDraftId.current = id; }, []);
  const [dismissals, setDismissals] = useState(0);
  const guide = open ? breathingGuide : null;
  // Defer teardown until the reverse motion ends. A save can also resolve while minimized.
  useEffect(() => {
    if (finishing && (!present || standaloneFolded)) clearPanelFlow();
  }, [clearPanelFlow, finishing, present, standaloneFolded]);
  if (!open && breathingGuide) setBreathingGuide(null);
  useEffect(() => {
    if (!present) setRecordingRequested(false);
  }, [present, setRecordingRequested]);
  if (!present && newRecordingForId !== null) setNewRecordingForId(null);
  if (!present && toolsRequested) setToolsOpen(false);
  // A turn can start from the tools or a reminder too. Its question always comes into view, never behind the menu.
  if (waveConversation.busy !== answering) {
    setAnswering(waveConversation.busy);
    if (waveConversation.busy) setToolsOpen(false);
  }
  // The same goes for a check-in opened or picked up in the chat, often from that menu.
  const toolTurn = waveConversation.messages.find(({ tool }) => tool && !tool.folded);
  const toolShown = toolTurn ? `${toolTurn.id}:${toolTurn.tool?.opened}` : null;
  if (toolShown !== lastToolShown) {
    setLastToolShown(toolShown);
    if (toolShown) setToolsOpen(false);
  }
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [waveformProgress] = useState(() => new Animated.Value(0));
  const active = library.hasActiveSession || library.isBusy;
  const showRecordingControls = library.hasActiveSession && !library.isStarting;
  const finishedRecording = library.recordings.find(recording => recording.id === finishedRecordingId);
  const handoffState = finishedRecording && recordingHandoffState(finishedRecording);
  const showHandoff = library.isStopping || (!active && Boolean(finishedRecording) && newRecordingForId !== finishedRecordingId);
  const canStartAnother = showHandoff && !active && finishedRecording && handoffState !== 'ready' &&
    recordingRecovery(finishedRecording)?.action !== 'record';
  // A demo summary that is still being written keeps its place until it is ready.
  const canRecord = !active && !(showHandoff && finishedRecording?.demoCase && handoffState === 'processing');
  function requestRecording() {
    if (!canRecord) return;
    setToolsOpen(false);
    setNewRecordingForId(finishedRecordingId);
    setRecordingRequested(true);
  }
  function returnToChat() {
    setRecordingRequested(false);
    setNewRecordingForId(null);
  }
  const tools = useWaveTools(() => requestRecording());
  // These have the panel to themselves. One opened in the chat is part of it.
  const hasStandalone = !chatTool && Boolean(practiceSession || moodSession || activityActionId || todoAction || moodOpening);
  const checkInOpen = hasStandalone && !standaloneFolded;
  const standaloneVisible = open && checkInOpen;
  const resume = standaloneFolded && (practiceSession ? { kind: 'practice' as const, title: 'Practice' }
    : moodSession ? { kind: 'mood' as const, title: 'Mood check-in' }
    : todoAction ? { kind: 'todo' as const, title: todoTitle(todoAction.title, todoAction.settings.exact_task) }
    : activityActionId ? { kind: 'activity' as const, title: 'Activity check-in' } : null);
  const showConsent = !showHandoff && !showRecordingControls && (recordingRequested || active);
  const showChat = !checkInOpen && !library.isStopping && !showRecordingControls && !showConsent;
  const chatShown = present && showChat;
  const toolsOpen = open && showChat && toolsRequested;
  function openMoodi() {
    void waveConversation.refreshAvailability();
    if (active) { openRecordingPrompt(); return; }
    // Whatever changed since the last look is ready for the next one.
    tools.refresh();
    dismissCheckIn();
    setRecordingRequested(false);
    setOpen(true);
  }
  // A reply can arrive after the sheet was minimized. It is kept in the chat, and never opens a screen by itself then.
  const heldTool = waveConversation.messages.find(({ tool }) => tool)?.tool;
  // A reply can take a while, so it is matched with what is open when it arrives.
  const suspendedTodo = standaloneFolded ? todoAction : null;
  const suspendedPractice = standaloneFolded ? practiceSession?.actionId : undefined;
  const latest = useRef({ open, heldTool, toolStarted, dismissals, suspendedTodo, suspendedPractice });
  useLayoutEffect(() => { latest.current = { open, heldTool, toolStarted, dismissals, suspendedTodo, suspendedPractice }; });
  function handleReply(reply: WaveReply | undefined) {
    if (!reply) return;
    const now = latest.current;
    if (reply.changed) tools.saved();
    // Moodi saved it from what was typed instead, or has a draft of it while nothing was entered here.
    const todo = now.suspendedTodo;
    if ((todo && savedTodoReport(reply.receipt, todo.id, todoReportDay.current, Boolean(todo.schedule?.repeat))) ||
      (now.suspendedPractice && savedPracticeDraft(reply.receipt, now.suspendedPractice, practiceDraftId.current))) clearPanelFlow();
    else if (now.heldTool && (savedInstead(reply.receipt, now.heldTool) ||
      (now.heldTool.folded && !now.toolStarted && now.heldTool.kind === reply.draft?.kind))) clearPanelFlow();
    const sameVisit = () => latest.current.open && latest.current.dismissals === dismissals;
    if (reply.destination && !reply.support && sameVisit()) void tools.openDestination(reply.destination, reply.action_id, undefined, undefined, sameVisit);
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
  }, [checkInOpen, guide, open, showChat, toolsOpen]);
  const returnFromCheckIn = useCallback(() => {
    Keyboard.dismiss();
    setBreathingGuide(null);
    setDismissals(value => value + 1);
    dismissCheckIn();
    if (Platform.OS === 'web') launcher.current?.focus();
  }, [dismissCheckIn]);
  const closePanel = useCallback(() => {
    returnFromCheckIn();
    setOpen(false);
  }, [returnFromCheckIn, setOpen]);
  const toolsButton = useRef<ComponentRef<typeof Pressable>>(null);
  // Escape and Android Back leave the breathing guide first, then the tools, then the sheet.
  const dismiss = useCallback(() => {
    if (guide) guide.onClose();
    else if (toolsOpen) {
      setToolsOpen(false);
      if (Platform.OS === 'web') toolsButton.current?.focus();
    } else closePanel();
  }, [closePanel, guide, toolsOpen]);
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
      <Pressable testID="moodi-backdrop" accessible={false} tabIndex={-1} onPress={closePanel} style={StyleSheet.absoluteFill} />
    </Animated.View> : null}
    <View ref={layer} pointerEvents="box-none" accessibilityElementsHidden={Boolean(guide)}
      importantForAccessibility={guide ? 'no-hide-descendants' : 'auto'} onLayout={event => setLaneWidth(event.nativeEvent.layout.width)}
      style={[styles.layer, {
        left: dock.inset + insets.left, right: dock.inset + insets.right, top: insets.top + theme.spacing.small,
        bottom: Math.max(dock.launcherBottom, keyboardHeight + theme.spacing.small),
      }]}>
      <Animated.View pointerEvents={open ? 'box-none' : 'none'} style={[styles.panelReveal, motion.sheet, !present && styles.hidden]}>
        {chatShown || chatTool ? <WaveChat key="chat" hidden={!chatShown} visible={open && chatShown}
          conversation={waveConversation} tools={tools} toolsOpen={toolsOpen} setToolsOpen={setToolsOpen}
          toolsButton={toolsButton} canRecord={canRecord} reduceMotion={motion.reduceMotion} onReply={handleReply} onBreathe={setBreathingGuide}
          onRecord={() => requestRecording()} onReturnToChat={returnFromCheckIn}
          resume={resume ? { ...resume, onPress: resumeStandalone } : null}
          notice={moodOpenError ?? tools.error ?? library.error ?? null}
          update={showHandoff ? <>
            <RecordingHandoff recording={finishedRecording} onRecordAgain={() => requestRecording()} reduceMotion={motion.reduceMotion} />
            {canStartAnother && canRecord ? <Pressable accessibilityRole="button" onPress={() => requestRecording()} style={styles.newRecording}>
              <Text style={styles.link}>{finishedRecording.demoCase ? 'New session' : 'New recording'}</Text>
            </Pressable> : null}
          </> : null} /> : null}
        {hasStandalone && practiceSession ? <View style={[styles.guidedPanel, !checkInOpen && styles.hidden]}>
          <PracticeActionFlow key={`${practiceSession.actionId}:${practiceSession.attemptId ?? practiceSession.reminderDay?.local_date ?? 'new'}`}
            actionId={practiceSession.actionId} initialAttemptId={practiceSession.attemptId} reminderDay={practiceSession.reminderDay}
            visible={standaloneVisible} onClose={finishCheckIn} onSaved={practiceSaved} onStartedChange={setToolStarted}
            onBreathe={setBreathingGuide} onReturnToChat={returnFromCheckIn} onDraftChange={trackPracticeDraft} />
        </View> : hasStandalone && moodSession ? <View style={[styles.guidedPanel, !checkInOpen && styles.hidden]}>
          <MoodEntryWizard key={moodSession.draft?.id ?? moodSession.action.id} action={moodSession.action} draft={moodSession.draft!}
            onClose={finishCheckIn} onStartedChange={setToolStarted} onReturnToChat={returnFromCheckIn} />
        </View> : hasStandalone && activityActionId ? <View style={[styles.guidedPanel, !checkInOpen && styles.hidden]}>
          <ActivityActionFlow key={`${activityActionId}:${activityReminderDay?.local_date ?? "new"}`} actionId={activityActionId} reminderDay={activityReminderDay}
            visible={standaloneVisible} onClose={finishCheckIn} onSaved={refreshActions} onStepChange={setActivityStep} onReturnToChat={returnFromCheckIn} />
        </View> : hasStandalone && todoAction ? <View style={[styles.panel, styles.todoPanel, !checkInOpen && styles.hidden]}>
          <TodoCheckIn key={todoAction.id + (todoOccurrenceDate ?? "")} action={todoAction} occurrenceDate={todoOccurrenceDate}
            onSaved={todoSaved} onStartedChange={setToolStarted} onReturnToChat={returnFromCheckIn} onReportDateChange={trackTodoReportDay} />
        </View> : present && !showChat ? <View style={styles.panel}>
            <ScrollView style={styles.scroller} contentContainerStyle={styles.panelContent} keyboardShouldPersistTaps="handled">
              {moodOpening ? <>
                <GuidedActionNavigation onReturnToChat={returnFromCheckIn} />
                <Text accessibilityLiveRegion="polite" style={styles.copy}>Opening your check-in…</Text>
              </> : <>
                {recordingSaveFailed ? errorMessage : null}
                {library.isStopping ? <RecordingHandoff recording={finishedRecording} onRecordAgain={() => requestRecording()} reduceMotion={motion.reduceMotion} />
                  : showRecordingControls ? <>
                    <Text accessibilityRole="header" aria-live="polite" style={styles.recordingStatus}>{recordingStatus}</Text>
                    <View style={styles.callCard}>
                      <RecordingWaveform progress={waveformProgress} animating={library.isRecording && !motion.reduceMotion} />
                      <Text accessibilityLabel={`Recorded duration ${recordedDuration}`} style={styles.timer}>{recordedDuration}</Text>
                    </View>
                  </> : <RecordingConsentPrompt onDismiss={returnToChat} />}
                {!recordingSaveFailed ? errorMessage : null}
              </>}
            </ScrollView>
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
      <Animated.View style={[styles.launcher, showChat && open && keyboardHeight > 0 && styles.hidden, { backgroundColor, transform: [{ translateX }] }]}>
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
    {guide ? <BreatheWithMoodi {...guide} reduceMotion={motion.reduceMotion} recording={active} /> : null}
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
