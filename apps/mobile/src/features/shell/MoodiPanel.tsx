import { PracticeActionFlow, type PracticeFlowStep } from '../actions/PracticeActionFlow';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type PropsWithChildren } from 'react';
import { Animated, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { MoodEntryWizard } from '../actions/MoodEntryWizard';
import { ActivityActionFlow, type ActivityFlowStep } from '../actions/ActivityActionFlow';
import { TodoCheckIn } from '../actions/TodoCheckIn';
import type { TodoAction } from '../actions/todoTypes';
import type { RatingAction, RatingEntry } from '../actions/actionTypes';
import { openDailyMoodEntry, openMoodReminder } from '../actions/actionsApi';
import type { MoodReminder } from '../actions/moodReminderDomain';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { RecordingConsentPrompt } from '../recordings/RecordingConsentPrompt';
import { recordingRecovery } from '../recordings/recordingRecovery';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';
import { formatDuration } from '../journey/sessionPresentation';
import { RecordingHandoff } from './RecordingHandoff';
import { RecordingWaveform } from './RecordingWaveform';
import { maxMoodiPanelWidth, moodiLauncherWidth, useMoodiRecordingMotion } from './useMoodiRecordingMotion';

type MoodSession = { action: RatingAction; draft?: RatingEntry; reminder?: MoodReminder };
const activityDialogHeights: Record<ActivityFlowStep, number> = {
  agreement: 400, choose: 420, time: 320, ready: 280,
  outcome: 420, feelings: 310, review: 420, saved: 260,
};
const practiceDialogHeights: Record<PracticeFlowStep, number> = {
  agreement: 480, choice: 420, timer: 420, outcome: 530, tension: 640, notes: 480, review: 560,
};
type PanelState = {
  practiceSession: { actionId: string; attemptId?: string } | null;
  practiceStep: PracticeFlowStep;
  setPracticeStep: (step: PracticeFlowStep) => void;
  openPracticeCheckIn: (actionId: string, attemptId?: string) => void;
  closePracticeCheckIn: () => void;
  practiceSaved: () => void;
  open: boolean;
  setOpen: (value: boolean) => void;
  openRecordingPrompt: () => void;
  moodSession: MoodSession | null;
  activityActionId: string | null;
  activityStep: ActivityFlowStep;
  setActivityStep: (step: ActivityFlowStep) => void;
  openMoodCheckIn: (session: MoodSession) => Promise<void>;
  moodOpening: boolean;
  moodOpenError: string | null;
  openActivityCheckIn: (actionId: string) => void;
  closeMoodCheckIn: () => void;
  closeActivityCheckIn: () => void;
  todoAction: TodoAction | null;
  openTodoAction: (action: TodoAction) => void;
  closeTodoAction: () => void;
  todoSaved: (action: TodoAction) => void;
  resetPanel: () => void;
  entryVersion: number;
};
const PanelContext = createContext<PanelState | null>(null);
export function MoodiPanelProvider({ children }: PropsWithChildren) {
  const [practiceSession, setPracticeSession] = useState<{ actionId: string; attemptId?: string } | null>(null);
  const [practiceStep, setPracticeStep] = useState<PracticeFlowStep>('agreement');
  const [open, setOpen] = useState(false);
  const [moodSession, setMoodSession] = useState<MoodSession | null>(null);
  const [activityActionId, setActivityActionId] = useState<string | null>(null);
  const [activityStep, setActivityStep] = useState<ActivityFlowStep>('agreement');
  const [todoAction, setTodoAction] = useState<TodoAction | null>(null);
  const [entryVersion, setEntryVersion] = useState(0);
  const moodRequest = useRef(0);
  const [moodOpening, setMoodOpening] = useState(false);
  const [moodOpenError, setMoodOpenError] = useState<string | null>(null);
  const openMoodCheckIn = async (session: MoodSession) => {
    const request = ++moodRequest.current;
    setMoodOpening(true); setMoodOpenError(null); setTodoAction(null); setOpen(true);
    try {
      const entry = session.reminder ? await openMoodReminder(session.reminder) : await openDailyMoodEntry(session.action.id);
      if (request !== moodRequest.current) return;
      if (entry.status === 'confirmed') { setEntryVersion(value => value + 1); setOpen(false); return; }
      setPracticeSession(null); setActivityActionId(null);
      setMoodSession({ action: session.action, draft: entry });
    } catch (cause) {
      if (request === moodRequest.current) setMoodOpenError(cause instanceof Error ? cause.message : 'Could not open your check-in. Please try again.');
    } finally { if (request === moodRequest.current) setMoodOpening(false); }
  };
  const openActivityCheckIn = (actionId: string) => { ++moodRequest.current; setMoodOpening(false); setPracticeSession(null); setMoodSession(null); setTodoAction(null); setActivityStep('agreement'); setActivityActionId(actionId); setOpen(true); };
  const closeMoodCheckIn = () => { ++moodRequest.current; setMoodOpening(false); setMoodSession(null); setOpen(false); setEntryVersion(value => value + 1); };
  const closeActivityCheckIn = () => { setActivityActionId(null); setOpen(false); setEntryVersion(value => value + 1); };
  const openPracticeCheckIn = (actionId: string, attemptId?: string) => { ++moodRequest.current; setMoodOpening(false); setMoodSession(null); setActivityActionId(null); setTodoAction(null); setPracticeStep('agreement'); setPracticeSession({ actionId, attemptId }); setOpen(true); };
  const closePracticeCheckIn = () => { setPracticeSession(null); setOpen(false); setEntryVersion(value => value + 1); };
  const practiceSaved = () => setEntryVersion(value => value + 1);
  const clearPanelFlow = useCallback(() => {
    ++moodRequest.current;
    setMoodOpening(false);
    setMoodOpenError(null);
    setPracticeSession(null);
    setMoodSession(null);
    setActivityActionId(null);
    setTodoAction(null);
  }, []);
  const openTodoAction = useCallback((action: TodoAction) => {
    clearPanelFlow();
    setTodoAction(action);
    setOpen(true);
  }, [clearPanelFlow]);
  const closeTodoAction = () => { setTodoAction(null); setOpen(false); };
  const todoSaved = (action: TodoAction) => {
    setTodoAction(current => current?.id === action.id ? action : current);
    setEntryVersion(value => value + 1);
  };
  const openRecordingPrompt = useCallback(() => { clearPanelFlow(); setOpen(true); }, [clearPanelFlow]);
  const resetPanel = () => { clearPanelFlow(); setOpen(false); setEntryVersion(value => value + 1); };
  return <PanelContext.Provider value={{ practiceSession, practiceStep, setPracticeStep, openPracticeCheckIn, closePracticeCheckIn, practiceSaved, open, setOpen, openRecordingPrompt, moodSession, activityActionId, activityStep, setActivityStep, openMoodCheckIn,
    openActivityCheckIn, closeMoodCheckIn, closeActivityCheckIn, todoAction, openTodoAction, closeTodoAction, todoSaved,
    resetPanel, entryVersion, moodOpening, moodOpenError }}>{children}</PanelContext.Provider>;
}
export function useMoodiPanel() {
  const value = useContext(PanelContext);
  if (!value) throw new Error('Moodi panel provider is missing');
  return value;
}
export function MoodiPanel() {
  const { practiceSession, practiceStep, setPracticeStep, closePracticeCheckIn, practiceSaved, open, setOpen, openRecordingPrompt, moodSession, activityActionId, activityStep, setActivityStep, closeMoodCheckIn,
    closeActivityCheckIn, todoAction, closeTodoAction, todoSaved, moodOpening, moodOpenError } = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const { finishedRecordingId, recordingSaveFailed } = library;
  const insets = useSafeAreaInsets();
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [waveformProgress] = useState(() => new Animated.Value(0));
  const [newRecordingForId, setNewRecordingForId] = useState<string | null>(null);
  const active = library.hasActiveSession || library.isBusy;
  const showRecordingControls = library.hasActiveSession && !library.isStarting;
  const finishedRecording = library.recordings.find(recording => recording.id === finishedRecordingId);
  const showHandoff = library.isStopping || (!active && Boolean(finishedRecording) && newRecordingForId !== finishedRecordingId);
  const canStartAnother = showHandoff && !active && finishedRecording && recordingRecovery(finishedRecording)?.action !== 'record';
  const startAnother = () => setNewRecordingForId(finishedRecordingId);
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
  const recordingPanelOpen = open && !practiceSession && !moodSession && !activityActionId && !todoAction;
  const motion = useMoodiRecordingMotion(recordingPanelOpen);
  const launcher = useRef<ComponentRef<typeof Pressable>>(null);
  const closePanel = useCallback(() => {
    Keyboard.dismiss();
    setNewRecordingForId(null);
    setOpen(false);
    if (Platform.OS === 'web') launcher.current?.focus();
  }, [setOpen]);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'web' || !open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      closePanel();
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [closePanel, open]));
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', event => setKeyboardHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => {
    if (recordingSaveFailed) openRecordingPrompt();
  }, [openRecordingPrompt, recordingSaveFailed]);
  return <View pointerEvents="box-none" onLayout={event => motion.setLayerWidth(event.nativeEvent.layout.width)}
    style={[styles.layer, { bottom: Math.max(64 + insets.bottom + 12, keyboardHeight + 8), top: insets.top + 16 }]}>
    {practiceSession ? <View style={[styles.moodPanel, styles.activityPanel, { maxHeight: '90%' },
      { height: practiceDialogHeights[practiceStep] }, !open && styles.hidden]}>
      <PracticeActionFlow key={`${practiceSession.actionId}:${practiceSession.attemptId ?? 'new'}`}
        actionId={practiceSession.actionId} initialAttemptId={practiceSession.attemptId}
        onClose={closePracticeCheckIn} onSaved={practiceSaved} onStepChange={setPracticeStep} />
    </View> : moodSession ? <View style={[styles.moodPanel, styles.checkInPanel, !open && styles.hidden]}>
      <MoodEntryWizard key={moodSession.draft?.id ?? moodSession.action.id} action={moodSession.action} draft={moodSession.draft!} onClose={closeMoodCheckIn} />
    </View> : activityActionId ? <View style={[styles.moodPanel, styles.activityPanel,
      { height: activityDialogHeights[activityStep] }, !open && styles.hidden]}>
      <ActivityActionFlow key={activityActionId} actionId={activityActionId}
        onClose={closeActivityCheckIn} onStepChange={setActivityStep} />
    </View> : todoAction ? <View style={[styles.moodPanel, styles.activityPanel, styles.todoPanel, !open && styles.hidden]}>
      <TodoCheckIn key={todoAction.id} action={todoAction} onClose={closeTodoAction} onSaved={todoSaved} />
    </View> : open ? <Animated.View
      pointerEvents={motion.revealing ? 'none' : 'auto'}
      aria-hidden={motion.revealing}
      accessibilityElementsHidden={motion.revealing}
      importantForAccessibility={motion.revealing ? 'no-hide-descendants' : 'auto'}
      style={[styles.panelReveal, motion.revealing && { width: motion.revealWidth, overflow: 'hidden' }]}>
      <View style={[styles.panel, motion.panelWidth > 0 && { width: motion.panelWidth }]}>
        <View style={styles.header}>
          {canStartAnother ? <Pressable accessibilityRole="button" onPress={startAnother} style={styles.newRecording}>
            <Text style={styles.copy}>{finishedRecording.demoCase ? 'New session' : 'New recording'}</Text>
          </Pressable> : null}
          <Pressable accessibilityRole="button" accessibilityLabel="Minimize Moodi" onPress={closePanel} style={styles.close}>
            <Text style={styles.copy}>−</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.panelContent}>
          {moodOpening ? <Text accessibilityLiveRegion="polite" style={styles.copy}>Opening your check-in…</Text> : null}
          {moodOpenError ? <Text accessibilityRole="alert" style={styles.copy}>{moodOpenError}</Text> : null}
          {recordingSaveFailed ? errorMessage : null}
          {showHandoff ? <RecordingHandoff recording={finishedRecording} onRecordAgain={startAnother} /> : showRecordingControls ? <>
            <Text accessibilityRole="header" aria-live="polite" style={styles.recordingStatus}>{recordingStatus}</Text>
            <View style={styles.callCard}>
              <RecordingWaveform progress={waveformProgress} animating={library.isRecording && !motion.reduceMotion} />
              <Text accessibilityLabel={`Recorded duration ${recordedDuration}`} style={styles.timer}>{recordedDuration}</Text>
            </View>
          </> : <RecordingConsentPrompt onDismiss={closePanel} />}
          {!recordingSaveFailed ? errorMessage : null}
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
      </View>
    </Animated.View> : null}
    {open ? <>
      <Animated.View pointerEvents="none" accessible={false} style={[styles.panelTailBorder,
        recordingPanelOpen && { right: undefined, left: 15, opacity: motion.tailOpacity }]} />
      <Animated.View pointerEvents="none" accessible={false} style={[styles.panelTail,
        recordingPanelOpen && { right: undefined, left: 17, opacity: motion.tailOpacity }]} />
    </> : null}
    <Animated.View style={{ transform: [{ translateX: motion.launcherX }] }}>
      <Pressable ref={launcher} accessibilityRole="button" accessibilityLabel={launcherLabel}
        aria-expanded={open} onPress={open ? closePanel : active ? openRecordingPrompt : () => setOpen(true)}
        style={[styles.launcher, showRecordingControls && styles.recordingLauncher]}>
        <MoodiWave color={showRecordingControls ? '#33254B' : '#D7CCFF'} />
        {library.isRecording ? <View style={styles.recordingIndicator} /> : null}
        {library.isPaused ? <View aria-hidden style={styles.pausedIndicator}>
          <View style={styles.pauseBar} />
          <View style={styles.pauseBar} />
        </View> : null}
      </Pressable>
    </Animated.View>
  </View>;
}
const styles = StyleSheet.create({
  layer: { position: 'absolute', right: 16, left: 16, justifyContent: 'flex-end', alignItems: 'flex-end', gap: 8 },
  panelReveal: { alignSelf: 'flex-start', width: '100%', maxWidth: maxMoodiPanelWidth, flexShrink: 1, minHeight: 0 },
  panel: { backgroundColor: theme.colors.panel, borderRadius: 24, padding: 14, width: '100%', flexShrink: 1, minHeight: 0,
    borderWidth: 1, borderColor: '#4A4655', shadowColor: '#19151F', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.26, shadowRadius: 18, elevation: 10 },
  moodPanel: { backgroundColor: theme.colors.panel, borderRadius: 22, width: '100%', maxWidth: 400, height: 560, maxHeight: '100%', overflow: 'hidden',
    borderWidth: 1, borderColor: '#4A4655' },
  checkInPanel: { flexShrink: 1, minHeight: 0 },
  panelTailBorder: { position: 'absolute', right: 15, bottom: 56, width: 0, height: 0,
    borderLeftWidth: 12, borderRightWidth: 12, borderTopWidth: 12,
    borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: '#4A4655',
    zIndex: 1, elevation: 11 },
  panelTail: { position: 'absolute', right: 17, bottom: 58, width: 0, height: 0,
    borderLeftWidth: 10, borderRightWidth: 10, borderTopWidth: 10,
    borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: theme.colors.panel,
    zIndex: 2, elevation: 12 },
  activityPanel: { maxHeight: '78%', borderWidth: 1, borderColor: '#4A4655',
    shadowColor: '#19151F', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.26,
    shadowRadius: 18, elevation: 10 },
  todoPanel: { height: 320 },
  hidden: { display: 'none' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  newRecording: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  close: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  panelContent: { gap: 16, paddingBottom: 4, paddingTop: 8 },
  recordingStatus: {
    alignSelf: 'flex-start', backgroundColor: '#2C2835', color: theme.colors.panelText,
    fontSize: 22, fontWeight: '700', letterSpacing: -0.4, borderRadius: 13, padding: 10,
  },
  copy: { color: theme.colors.panelMuted, fontSize: 15, lineHeight: 23 },
  callCard: { backgroundColor: '#332E40', borderWidth: 1, borderColor: '#4A4259', borderRadius: 16,
    alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  timer: { color: '#C6B4FF', fontSize: 46, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 1 },
  recordingFooter: { flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'stretch', gap: 8, paddingTop: 12 },
  recordingButton: { minWidth: 44, minHeight: 48, flexShrink: 1, borderRadius: 12,
    paddingHorizontal: 10, paddingVertical: 8, alignItems: 'center', justifyContent: 'center' },
  pauseButton: { flexBasis: 88, borderWidth: 1, borderColor: '#51495E' },
  pauseText: { color: theme.colors.panelText, fontSize: 15, fontWeight: '700', textAlign: 'center' },
  endButton: { flexBasis: 138, backgroundColor: '#C6B4FF' },
  endText: { color: '#282038', fontSize: 15, fontWeight: '700', textAlign: 'center' },
  pressed: { opacity: 0.65 },
  launcher: { width: moodiLauncherWidth, height: moodiLauncherWidth, borderRadius: 19, backgroundColor: theme.colors.panel,
    alignItems: 'center', justifyContent: 'center', shadowColor: '#19151F', shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22, shadowRadius: 12, elevation: 7 },
  recordingLauncher: { backgroundColor: '#C6B4FF' },
  recordingIndicator: { position: 'absolute', top: 1, right: 1, width: 11, height: 11, borderRadius: 6,
    backgroundColor: '#77C5A0', borderWidth: 2, borderColor: theme.colors.panel },
  pausedIndicator: { position: 'absolute', top: 1, right: 1, width: 16, height: 16, borderRadius: 8,
    backgroundColor: '#33254B', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2 },
  pauseBar: { width: 2, height: 7, borderRadius: 1, backgroundColor: '#F0E9FF' },
});
