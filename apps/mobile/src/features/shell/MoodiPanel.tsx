import { PracticeActionFlow, type PracticeFlowStep } from '../actions/PracticeActionFlow';
import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type PropsWithChildren } from 'react';
import { Animated, AppState, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { MoodEntryWizard } from '../actions/MoodEntryWizard';
import { ActivityActionFlow, type ActivityFlowStep } from '../actions/ActivityActionFlow';
import type { RatingAction, RatingEntry } from '../actions/actionTypes';
import { openDailyMoodEntry, openMoodReminder } from '../actions/actionsApi';
import type { MoodReminder } from '../actions/moodReminderDomain';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { RecordingConsentPrompt } from '../recordings/RecordingConsentPrompt';
import { formatDuration } from '../journey/sessionPresentation';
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
  const [entryVersion, setEntryVersion] = useState(0);
  const moodRequest = useRef(0);
  const [moodOpening, setMoodOpening] = useState(false);
  const [moodOpenError, setMoodOpenError] = useState<string | null>(null);
  const openMoodCheckIn = async (session: MoodSession) => {
    const request = ++moodRequest.current;
    setMoodOpening(true); setMoodOpenError(null); setOpen(true);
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
  const openActivityCheckIn = (actionId: string) => { ++moodRequest.current; setMoodOpening(false); setPracticeSession(null); setMoodSession(null); setActivityStep('agreement'); setActivityActionId(actionId); setOpen(true); };
  const closeMoodCheckIn = () => { ++moodRequest.current; setMoodOpening(false); setMoodSession(null); setOpen(false); setEntryVersion(value => value + 1); };
  const closeActivityCheckIn = () => { setActivityActionId(null); setOpen(false); setEntryVersion(value => value + 1); };
  const openPracticeCheckIn = (actionId: string, attemptId?: string) => { ++moodRequest.current; setMoodOpening(false); setMoodSession(null); setActivityActionId(null); setPracticeStep('agreement'); setPracticeSession({ actionId, attemptId }); setOpen(true); };
  const closePracticeCheckIn = () => { setPracticeSession(null); setOpen(false); setEntryVersion(value => value + 1); };
  const practiceSaved = () => setEntryVersion(value => value + 1);
  const clearPanelFlow = () => {
    ++moodRequest.current;
    setMoodOpening(false);
    setMoodOpenError(null);
    setPracticeSession(null);
    setMoodSession(null);
    setActivityActionId(null);
  };
  const openRecordingPrompt = () => { clearPanelFlow(); setOpen(true); };
  const resetPanel = () => { clearPanelFlow(); setOpen(false); setEntryVersion(value => value + 1); };
  return <PanelContext.Provider value={{ practiceSession, practiceStep, setPracticeStep, openPracticeCheckIn, closePracticeCheckIn, practiceSaved, open, setOpen, openRecordingPrompt, moodSession, activityActionId, activityStep, setActivityStep, openMoodCheckIn,
    openActivityCheckIn, closeMoodCheckIn, closeActivityCheckIn, resetPanel, entryVersion, moodOpening, moodOpenError }}>{children}</PanelContext.Provider>;
}
export function useMoodiPanel() {
  const value = useContext(PanelContext);
  if (!value) throw new Error('Moodi panel provider is missing');
  return value;
}
export function MoodiPanel() {
  const { practiceSession, practiceStep, setPracticeStep, closePracticeCheckIn, practiceSaved, open, setOpen, moodSession, activityActionId, activityStep, setActivityStep, closeMoodCheckIn,
    closeActivityCheckIn, moodOpening, moodOpenError } = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const { consumePendingReview, pendingReviewId } = library;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [appState, setAppState] = useState(AppState.currentState);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const active = library.hasActiveSession || library.isBusy;
  const recordingPanelOpen = open && !practiceSession && !moodSession && !activityActionId;
  const motion = useMoodiRecordingMotion(recordingPanelOpen);
  const launcher = useRef<ComponentRef<typeof Pressable>>(null);
  const closePanel = () => {
    Keyboard.dismiss();
    setOpen(false);
    if (Platform.OS === 'web') launcher.current?.focus();
  };
  useEffect(() => {
    const subscription = AppState.addEventListener('change', setAppState);
    return () => subscription.remove();
  }, []);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', event => setKeyboardHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => {
    if (!pendingReviewId || appState !== 'active' || AppState.currentState !== 'active') return;
    const recordingId = pendingReviewId;
    consumePendingReview();
    setOpen(false);
    router.push({ pathname: '/session/[id]', params: { id: recordingId } });
  }, [appState, consumePendingReview, pendingReviewId, router, setOpen]);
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
    </View> : open ? <Animated.View
      pointerEvents={motion.revealing ? 'none' : 'auto'}
      aria-hidden={motion.revealing}
      accessibilityElementsHidden={motion.revealing}
      importantForAccessibility={motion.revealing ? 'no-hide-descendants' : 'auto'}
      style={[styles.panelReveal, motion.revealing && { width: motion.revealWidth, overflow: 'hidden' }]}>
      <View style={[styles.panel, motion.panelWidth > 0 && { width: motion.panelWidth }]}>
        <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel="Minimize Moodi" onPress={closePanel} style={styles.close}>
            <Text style={styles.copy}>−</Text>
          </Pressable>
        </View>
        <ScrollView contentContainerStyle={styles.panelContent}>
          {moodOpening ? <Text accessibilityLiveRegion="polite" style={styles.copy}>Opening your check-in…</Text> : null}
          {moodOpenError ? <Text accessibilityRole="alert" style={styles.copy}>{moodOpenError}</Text> : null}
          {library.hasActiveSession && !library.isStarting ? <>
            <Text accessibilityRole="header" style={styles.title}>{library.isStopping ? 'Saving your recording…' : library.isPaused ? 'Session paused' : 'Recording session'}</Text>
            <View style={styles.callCard}>
              <RecordingWaveform animating={library.isRecording} />
              <Text accessibilityLabel={`Recorded duration ${formatDuration(library.durationMs)}`} style={styles.timer}>{formatDuration(library.durationMs).padStart(5, '0')}</Text>
              <Text accessibilityLiveRegion="polite" style={styles.callCaption}>{library.isStopping ? 'Finalizing audio…' : library.isTransitioning ? library.isPaused ? 'Resuming…' : 'Pausing…' : library.isPaused ? 'Paused — tap Resume when you’re ready' : 'Recording in progress'}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={library.isPaused ? 'Resume recording' : 'Pause recording'}
              disabled={library.isBusy} onPress={() => void (library.isPaused ? library.resumeRecording() : library.pauseRecording())}
              style={({ pressed }) => [styles.secondaryRecordingButton, (pressed || library.isBusy) && styles.pressed]}>
              <Text style={styles.secondaryRecordingText}>{library.isPaused ? 'Resume' : 'Pause'}</Text>
              <SymbolView name={library.isPaused ? { ios: 'mic', android: 'mic', web: 'mic' } : { ios: 'pause', android: 'pause', web: 'pause' }}
                size={16} tintColor="#C6B4FF" />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="End session" disabled={library.isBusy} onPress={library.stopRecording}
              style={({ pressed }) => [styles.actionButton, (pressed || library.isBusy) && styles.pressed]}>
              <Text style={styles.actionText}>{library.isStopping ? 'Saving…' : 'End session'}</Text>
              <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={19} tintColor="#282038" />
            </Pressable>
          </> : <RecordingConsentPrompt onDismiss={closePanel} />}
          {library.error ? <Text accessibilityLiveRegion="assertive" style={styles.copy}>{library.error}</Text> : null}
        </ScrollView>
      </View>
    </Animated.View> : null}
    {open ? <>
      <Animated.View pointerEvents="none" accessible={false} style={[styles.panelTailBorder,
        recordingPanelOpen && { right: undefined, left: 15, opacity: motion.tailOpacity }]} />
      <Animated.View pointerEvents="none" accessible={false} style={[styles.panelTail,
        recordingPanelOpen && { right: undefined, left: 17, opacity: motion.tailOpacity }]} />
    </> : null}
    <Animated.View style={{ transform: [{ translateX: motion.launcherX }] }}>
      <Pressable ref={launcher} accessibilityRole="button" accessibilityLabel={open ? 'Minimize Moodi' : library.isPaused ? 'Open paused session controls' : active ? 'Open recording controls' : 'Ask Moodi'}
        aria-expanded={open} onPress={open ? closePanel : () => setOpen(true)}
        style={[styles.launcher, library.isRecording && styles.recordingLauncher]}>
        <MoodiWave color={library.isRecording ? '#33254B' : '#D7CCFF'} />
        {library.isRecording ? <View style={styles.recordingIndicator} /> : null}
        {library.isPaused ? <Text style={styles.pausedIndicator}>Ⅱ</Text> : null}
      </Pressable>
    </Animated.View>
  </View>;
}
const styles = StyleSheet.create({
  pausedIndicator: { position: 'absolute', right: 3, top: 0, color: '#D7CCFF', fontWeight: '800', fontSize: 16 },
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
  hidden: { display: 'none' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end' },
  close: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  panelContent: { gap: 16, paddingBottom: 4, paddingTop: 8 },
  title: { color: theme.colors.panelText, fontSize: 25, fontWeight: '700', letterSpacing: -0.5 },
  copy: { color: theme.colors.panelMuted, fontSize: 15, lineHeight: 23 },
  callCard: { backgroundColor: '#332E40', borderWidth: 1, borderColor: '#4A4259', borderRadius: 16,
    alignItems: 'center', paddingHorizontal: 12, paddingTop: 12, paddingBottom: 16 },
  timer: { color: '#C6B4FF', fontSize: 52, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: 1 },
  callCaption: { color: theme.colors.panelMuted, fontSize: 13, marginTop: 3 },
  actionButton: { alignSelf: 'flex-end', minHeight: 48, borderRadius: 13, backgroundColor: '#C6B4FF',
    paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  actionText: { color: '#282038', fontSize: 16, fontWeight: '700' },
  secondaryRecordingButton: { alignSelf: 'flex-end', minHeight: 44, borderRadius: 11, borderWidth: 1,
    borderColor: '#4A4259', paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  secondaryRecordingText: { color: '#C6B4FF', fontSize: 14, fontWeight: '600' },
  pressed: { opacity: 0.65 },
  launcher: { width: moodiLauncherWidth, height: moodiLauncherWidth, borderRadius: 19, backgroundColor: theme.colors.panel,
    alignItems: 'center', justifyContent: 'center', shadowColor: '#19151F', shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22, shadowRadius: 12, elevation: 7 },
  recordingLauncher: { backgroundColor: '#C6B4FF' },
  recordingIndicator: { position: 'absolute', top: 1, right: 1, width: 11, height: 11, borderRadius: 6,
    backgroundColor: '#77C5A0', borderWidth: 2, borderColor: theme.colors.panel },
});
