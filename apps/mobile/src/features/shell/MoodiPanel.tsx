import { PracticeActionFlow, type PracticeFlowStep } from '../actions/PracticeActionFlow';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type PropsWithChildren } from 'react';
import { Animated, BackHandler, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Alert } from '@/ui/alert';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { MoodEntryWizard } from '../actions/MoodEntryWizard';
import { ActivityActionFlow, type ActivityFlowStep } from '../actions/ActivityActionFlow';
import { TodoCheckIn } from '../actions/TodoCheckIn';
import type { ScheduledReminderDay } from '../reminders/reminderTypes';
import type { TodoAction } from '../actions/todoTypes';
import type { RatingAction, RatingEntry } from '../actions/actionTypes';
import { getRatingAction, invalidateActionReads, listActions, openDailyMoodEntry, openMoodReminder } from '../actions/actionsApi';
import type { MoodReminder } from '../actions/moodReminderDomain';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { RecordingConsentPrompt } from '../recordings/RecordingConsentPrompt';
import { recordingRecovery } from '../recordings/recordingRecovery';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';
import { formatDuration, sortedSessions } from '../journey/sessionPresentation';
import { showAgentSample } from '../agent/inspectSession';
import { isTodoAction } from '../actions/todoTypes';
import { WaveChat } from './WaveChat';
import { useWaveConversation, type WaveReply } from './useWaveConversation';
import { RecordingHandoff } from './RecordingHandoff';
import { RecordingWaveform } from './RecordingWaveform';
import type { MoodiDockMotion } from './useMoodiDockMotion';

type MoodSession = { action: RatingAction; draft?: RatingEntry; reminder?: MoodReminder };
const activityDialogHeights: Record<ActivityFlowStep, number> = {
  agreement: 480, choose: 580, time: 430, ready: 440,
  outcome: 600, feelings: 430, review: 620, saved: 360,
};
const practiceDialogHeights: Record<PracticeFlowStep, number> = {
  agreement: 480, choice: 420, timer: 420, outcome: 530, tension: 640, notes: 480, review: 560,
};
type PanelState = {
  practiceSession: { actionId: string; attemptId?: string; reminderDay?: ScheduledReminderDay } | null;
  practiceStep: PracticeFlowStep;
  setPracticeStep: (step: PracticeFlowStep) => void;
  openPracticeCheckIn: (actionId: string, attemptId?: string, reminderDay?: ScheduledReminderDay) => void;
  finishCheckIn: () => void;
  finishing: boolean;
  open: boolean;
  setOpen: (value: boolean) => void;
  openRecordingPrompt: () => void;
  refreshActions: () => void;
  moodSession: MoodSession | null;
  activityActionId: string | null;
  activityReminderDay: ScheduledReminderDay | undefined;
  activityStep: ActivityFlowStep;
  setActivityStep: (step: ActivityFlowStep) => void;
  openMoodCheckIn: (session: MoodSession) => Promise<boolean>;
  moodOpening: boolean;
  moodOpenError: string | null;
  openActivityCheckIn: (actionId: string, reminderDay?: ScheduledReminderDay) => void;
  openActivityConversation: (actionId: string) => void;
  activityConversation: boolean;
  todoAction: TodoAction | null;
  openTodoAction: (action: TodoAction) => void;
  clearPanelFlow: () => void;
  todoSaved: (action: TodoAction) => void;
  resetPanel: () => void;
  waveConversation: ReturnType<typeof useWaveConversation>;
  entryVersion: number;
};
const PanelContext = createContext<PanelState | null>(null);
export function MoodiPanelProvider({ children }: PropsWithChildren) {
  const waveConversation = useWaveConversation();
  const [practiceSession, setPracticeSession] = useState<{ actionId: string; attemptId?: string; reminderDay?: ScheduledReminderDay } | null>(null);
  const [practiceStep, setPracticeStep] = useState<PracticeFlowStep>('agreement');
  const [open, setOpen] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [moodSession, setMoodSession] = useState<MoodSession | null>(null);
  const [activityConversation, setActivityConversation] = useState(false);
  const [activityActionId, setActivityActionId] = useState<string | null>(null);
  const [activityReminderDay, setActivityReminderDay] = useState<ScheduledReminderDay>();
  const [activityStep, setActivityStep] = useState<ActivityFlowStep>('agreement');
  const [todoAction, setTodoAction] = useState<TodoAction | null>(null);
  const [entryVersion, setEntryVersion] = useState(0);
  const moodRequest = useRef(0);
  const [moodOpening, setMoodOpening] = useState(false);
  const [moodOpenError, setMoodOpenError] = useState<string | null>(null);
  // Minimizing keeps the current form mounted. Reopen it in place, and ask before
  // replacing a work-in-progress form with a different task.
  const switchTask = useCallback(<T,>(start: () => T | Promise<T>): Promise<T | undefined> => {
    const unfinished = moodSession || (activityActionId && activityStep !== 'agreement' && activityStep !== 'saved') ||
      (practiceSession && practiceStep !== 'agreement');
    if (!unfinished) return Promise.resolve(start());
    return new Promise<T | undefined>((resolve, reject) => {
      Alert.alert('Switch check-ins?', 'Unsaved changes in your open check-in will be lost. Switch anyway?', [
        { text: 'Keep working', style: 'cancel', onPress: () => { setOpen(true); resolve(undefined); } },
        { text: 'Switch', style: 'destructive', onPress: () => { void Promise.resolve().then(start).then(resolve, reject); } },
      ]);
    });
  }, [activityActionId, activityStep, moodSession, practiceSession, practiceStep]);
  const openMoodCheckIn = async (session: MoodSession) => {
    if (moodSession?.action.id === session.action.id && (!session.reminder ||
      moodSession.draft?.id === session.reminder.entry_id)) { setOpen(true); return true; }
    return (await switchTask(() => loadMood(session))) === true;
  };
  async function loadMood(session: MoodSession) {
    setPracticeSession(null); setActivityActionId(null); setMoodSession(null);
    const request = ++moodRequest.current;
    setMoodOpening(true); setMoodOpenError(null); setTodoAction(null); setOpen(true);
    try {
      const entry = session.reminder ? await openMoodReminder(session.reminder) : await openDailyMoodEntry(session.action.id);
      if (request !== moodRequest.current) return false;
      if (entry.status === 'confirmed') { setEntryVersion(value => value + 1); setOpen(false); return false; }
      setMoodSession({ action: session.action, draft: entry });
      return true;
    } catch (cause) {
      if (request === moodRequest.current) setMoodOpenError(cause instanceof Error ? cause.message : 'Could not open your check-in. Please try again.');
      return false;
    } finally { if (request === moodRequest.current) setMoodOpening(false); }
  }
  const openActivityCheckIn = (actionId: string, reminderDay?: ScheduledReminderDay) => {
    if (activityActionId === actionId && activityReminderDay?.local_date === reminderDay?.local_date &&
        activityReminderDay?.time_zone === reminderDay?.time_zone) { setOpen(true); return; }
    switchTask(() => {
      clearPanelFlow();
      setActivityStep('agreement'); setActivityActionId(actionId); setActivityReminderDay(reminderDay); setOpen(true);
    });
  };
  const openActivityConversation = (actionId: string) => {
    if (!showAgentSample()) {
      openActivityCheckIn(actionId);
      return;
    }
    void switchTask(() => {
      clearPanelFlow();
      setActivityConversation(true);
      setOpen(true);
      void waveConversation.send('Open an activity check-in', false, actionId);
    });
  };
  const openPracticeCheckIn = (actionId: string, attemptId?: string, reminderDay?: ScheduledReminderDay) => {
    if (practiceSession?.actionId === actionId && practiceSession.attemptId === attemptId &&
        practiceSession.reminderDay?.local_date === reminderDay?.local_date &&
        practiceSession.reminderDay?.time_zone === reminderDay?.time_zone) { setOpen(true); return; }
    switchTask(() => {
      clearPanelFlow();
      setPracticeStep('agreement'); setPracticeSession({ actionId, attemptId, reminderDay }); setOpen(true);
    });
  };
  const finishCheckIn = () => { setFinishing(true); setOpen(false); setEntryVersion(value => value + 1); };
  const clearPanelFlow = useCallback(() => {
    ++moodRequest.current;
    setFinishing(false);
    setMoodOpening(false);
    setMoodOpenError(null);
    setPracticeSession(null);
    setMoodSession(null);
    setActivityActionId(null);
    setActivityConversation(false);
    setActivityReminderDay(undefined);
    setTodoAction(null);
  }, []);
  const openTodoAction = (action: TodoAction) => switchTask(() => {
    clearPanelFlow(); setTodoAction(action); setOpen(true);
  });
  const todoSaved = (action: TodoAction) => {
    setTodoAction(current => current?.id === action.id ? action : current);
    setEntryVersion(value => value + 1);
  };
  const openRecordingPrompt = useCallback(() => switchTask(() => {
    clearPanelFlow(); setOpen(true);
  }), [clearPanelFlow, switchTask]);
  const refreshActions = () => setEntryVersion(value => value + 1);
  const resetPanel = () => { waveConversation.reset(); clearPanelFlow(); setOpen(false); setEntryVersion(value => value + 1); };
  return <PanelContext.Provider value={{ practiceSession, practiceStep, setPracticeStep, openPracticeCheckIn, finishCheckIn, finishing, open, setOpen, openRecordingPrompt, moodSession, activityActionId, activityReminderDay, activityStep, setActivityStep, openMoodCheckIn,
    openActivityCheckIn, openActivityConversation, activityConversation, todoAction, openTodoAction, clearPanelFlow, todoSaved,
    resetPanel, entryVersion, moodOpening, moodOpenError, refreshActions, waveConversation }}>{children}</PanelContext.Provider>;
}
export function useMoodiPanel() {
  const value = useContext(PanelContext);
  if (!value) throw new Error('Moodi panel provider is missing');
  return value;
}
export function MoodiPanel({ motion }: { motion: MoodiDockMotion }) {
  const { practiceSession, practiceStep, setPracticeStep, finishCheckIn, finishing, open, setOpen, openRecordingPrompt, moodSession, activityActionId, activityReminderDay, activityStep, setActivityStep,
    todoAction, clearPanelFlow, todoSaved, moodOpening, moodOpenError, activityConversation,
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
  const { dock, insets, present, progress } = motion;
  const [laneWidth, setLaneWidth] = useState<number>(theme.control.launcher);
  const [newRecordingForId, setNewRecordingForId] = useState<string | null>(null);
  // Defer teardown until the reverse motion ends. A save can also resolve while minimized.
  useEffect(() => {
    if (!present && (finishing || todoAction)) clearPanelFlow();
  }, [clearPanelFlow, finishing, present, todoAction]);
  if (!present && newRecordingForId !== null) setNewRecordingForId(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [waveformProgress] = useState(() => new Animated.Value(0));
  const active = library.hasActiveSession || library.isBusy;
  const showRecordingControls = library.hasActiveSession && !library.isStarting;
  const finishedRecording = library.recordings.find(recording => recording.id === finishedRecordingId);
  const showHandoff = library.isStopping || (!active && Boolean(finishedRecording) && newRecordingForId !== finishedRecordingId);
  const showWave = showAgentSample() && (activityConversation || (!active && !showHandoff)) && !moodOpening && !moodOpenError;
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
  const launcher = useRef<ComponentRef<typeof Pressable>>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const overlay = useRef<ComponentRef<typeof View>>(null);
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
  const closePanel = useCallback(() => {
    Keyboard.dismiss();
    setOpen(false);
    if (Platform.OS === 'web') launcher.current?.focus();
  }, [setOpen]);
  useFocusEffect(useCallback(() => {
    if (!open) return;
    if (Platform.OS === 'android') {
      const back = BackHandler.addEventListener('hardwareBackPress', () => { closePanel(); return true; });
      return () => back.remove();
    }
    if (Platform.OS !== 'web') return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      // TextInput consumes key events during bubbling. Let a nested modal own its own Escape.
      const root = overlay.current as unknown as HTMLElement | null;
      if (event.target instanceof Node && event.target !== document.body && !root?.contains(event.target)) return;
      event.preventDefault();
      closePanel();
    }
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [closePanel, open]));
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
    <View pointerEvents="box-none" onLayout={event => setLaneWidth(event.nativeEvent.layout.width)}
      style={[styles.layer, {
        left: dock.inset + insets.left, right: dock.inset + insets.right, top: insets.top + theme.spacing.small,
        bottom: Math.max(dock.launcherBottom, keyboardHeight + theme.spacing.small),
      }]}>
      <Animated.View pointerEvents={open ? 'auto' : 'none'} style={[styles.panelReveal, motion.sheet, !present && styles.hidden]}>
        {practiceSession ? <View style={[styles.moodPanel, styles.activityPanel,
          { height: practiceDialogHeights[practiceStep] }]}>
          <PracticeActionFlow key={`${practiceSession.actionId}:${practiceSession.attemptId ?? practiceSession.reminderDay?.local_date ?? 'new'}`}
            actionId={practiceSession.actionId} initialAttemptId={practiceSession.attemptId} reminderDay={practiceSession.reminderDay}
            onClose={finishCheckIn} onSaved={refreshActions} onStepChange={setPracticeStep} />
        </View> : moodSession ? <View style={styles.moodPanel}>
          <MoodEntryWizard key={moodSession.draft?.id ?? moodSession.action.id} action={moodSession.action} draft={moodSession.draft!} onClose={finishCheckIn} />
        </View> : activityActionId ? <View style={[styles.moodPanel, styles.activityPanel,
          { height: activityDialogHeights[activityStep] }]}>
          <ActivityActionFlow key={`${activityActionId}:${activityReminderDay?.local_date ?? "new"}`} actionId={activityActionId} reminderDay={activityReminderDay}
            onClose={finishCheckIn} onSaved={refreshActions} onStepChange={setActivityStep} />
        </View> : todoAction ? <View style={[styles.panel, styles.todoPanel]}>
          <TodoCheckIn key={todoAction.id} action={todoAction} onSaved={todoSaved} />
        </View> : present || showWave ? <View style={styles.panel}>
            {present && <ScrollView style={styles.scroller} contentContainerStyle={styles.panelContent} keyboardShouldPersistTaps="handled">
              {moodOpening ? <Text accessibilityLiveRegion="polite" style={styles.copy}>Opening your check-in…</Text> : null}
              {moodOpenError ? <Text accessibilityRole="alert" style={styles.copy}>{moodOpenError}</Text> : null}
              {recordingSaveFailed ? errorMessage : null}
              {showHandoff ? <RecordingHandoff recording={finishedRecording} onRecordAgain={startAnother} /> : showRecordingControls ? <>
                <Text accessibilityRole="header" aria-live="polite" style={styles.recordingStatus}>{recordingStatus}</Text>
                <View style={styles.callCard}>
                  <RecordingWaveform progress={waveformProgress} animating={library.isRecording && !motion.reduceMotion} />
                  <Text accessibilityLabel={`Recorded duration ${recordedDuration}`} style={styles.timer}>{recordedDuration}</Text>
                </View>
              </> : !moodOpening ? <RecordingConsentPrompt /> : null}
              {canStartAnother ? <Pressable accessibilityRole="button" onPress={startAnother} style={styles.newRecording}>
                <Text style={styles.link}>{finishedRecording.demoCase ? 'New session' : 'New recording'}</Text>
              </Pressable> : null}
              {!recordingSaveFailed ? errorMessage : null}
            </ScrollView>}
            {showWave && <WaveChat conversation={waveConversation} onReply={handleWaveReply} />}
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
          aria-expanded={open} disabled={finishing} onPress={open ? closePanel : active ? openRecordingPrompt : () => setOpen(true)}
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
  moodPanel: { flexShrink: 1, minHeight: 0, backgroundColor: theme.colors.panel, borderRadius: theme.radius.sheet,
    width: '100%', maxWidth: 420, height: 604, maxHeight: '100%', overflow: 'hidden',
    borderWidth: 1, borderColor: theme.colors.panelLine },
  scroller: { flexGrow: 0, flexShrink: 1 },
  activityPanel: {
    shadowColor: '#19151F', shadowOffset: { width: 0, height: 12 }, shadowOpacity: 0.26,
    shadowRadius: 18, elevation: 10 },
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
