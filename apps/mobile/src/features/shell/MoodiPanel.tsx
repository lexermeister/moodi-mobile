import { createContext, useCallback, useContext, useRef, useState, type PropsWithChildren } from 'react';
import { Alert } from '@/ui/alert';
import { openDailyMoodEntry, openMoodReminder } from '../actions/actionsApi';
import type { RatingAction, RatingEntry } from '../actions/actionTypes';
import type { ActivityFlowStep } from '../actions/ActivityActionFlow';
import type { MoodReminder } from '../actions/moodReminderDomain';
import type { PracticeFlowStep } from '../actions/PracticeActionFlow';
import type { TodoAction } from '../actions/todoTypes';
import type { ScheduledReminderDay } from '../reminders/reminderTypes';
import { useWaveConversation } from './useWaveConversation';

type MoodSession = { action: RatingAction; draft?: RatingEntry; reminder?: MoodReminder };
type PanelState = {
  practiceSession: { actionId: string; attemptId?: string; reminderDay?: ScheduledReminderDay } | null;
  practiceStep: PracticeFlowStep;
  setPracticeStep: (step: PracticeFlowStep) => void;
  openPracticeCheckIn: (actionId: string, attemptId?: string, reminderDay?: ScheduledReminderDay) => void;
  finishCheckIn: () => void;
  finishing: boolean;
  practiceSaved: () => void;
  open: boolean;
  setOpen: (value: boolean) => void;
  openChat: () => void;
  openRecordingPrompt: () => void;
  refreshActions: () => void;
  recordingRequested: boolean;
  setRecordingRequested: (value: boolean) => void;
  checkInUntouched: boolean;
  moodSession: MoodSession | null;
  activityActionId: string | null;
  activityReminderDay: ScheduledReminderDay | undefined;
  activityStep: ActivityFlowStep;
  setActivityStep: (step: ActivityFlowStep) => void;
  openMoodCheckIn: (session: MoodSession) => Promise<boolean>;
  moodOpening: boolean;
  moodOpenError: string | null;
  openActivityCheckIn: (actionId: string, reminderDay?: ScheduledReminderDay) => void;
  openActivityConversation: (actionId: string, reminderDay?: ScheduledReminderDay, words?: string) => void;
  todoAction: TodoAction | null;
  todoOccurrenceDate: string | null;
  openTodoAction: (action: TodoAction, occurrenceDate?: string | null) => void;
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
  const [recordingRequested, setRecordingRequested] = useState(false);
  const [moodSession, setMoodSession] = useState<MoodSession | null>(null);
  const [activityActionId, setActivityActionId] = useState<string | null>(null);
  const [activityReminderDay, setActivityReminderDay] = useState<ScheduledReminderDay>();
  const [activityStep, showActivityStep] = useState<ActivityFlowStep>('agreement');
  const [todoAction, setTodoAction] = useState<TodoAction | null>(null);
  const [todoOccurrenceDate, setTodoOccurrenceDate] = useState<string | null>(null);
  const [entryVersion, setEntryVersion] = useState(0);
  const moodRequest = useRef(0);
  const [moodOpening, setMoodOpening] = useState(false);
  const [moodOpenError, setMoodOpenError] = useState<string | null>(null);
  const setActivityStep = useCallback((step: ActivityFlowStep) => {
    showActivityStep(step);
    if (step === 'saved') setEntryVersion(value => value + 1);
  }, []);
  const unfinished = Boolean(moodSession || (activityActionId && activityStep !== 'agreement' && activityStep !== 'saved') ||
    (practiceSession && practiceStep !== 'agreement'));
  // A reminder's check-in keeps the day it was sent for, so it stays open too.
  const checkInUntouched = !unfinished && Boolean((activityActionId && !activityReminderDay) ||
    (practiceSession && !practiceSession.reminderDay));
  // Minimizing keeps the current form mounted. Reopen it in place, and ask before
  // replacing a work-in-progress form with a different task.
  const switchTask = useCallback(<T,>(start: () => T | Promise<T>): Promise<T | undefined> => {
    if (!unfinished) return Promise.resolve(start());
    return new Promise<T | undefined>((resolve, reject) => {
      Alert.alert('Switch check-ins?', 'Unsaved changes in your open check-in will be lost. Switch anyway?', [
        { text: 'Keep working', style: 'cancel', onPress: () => { setOpen(true); resolve(undefined); } },
        { text: 'Switch', style: 'destructive', onPress: () => { void Promise.resolve().then(start).then(resolve, reject); } },
      ]);
    });
  }, [unfinished]);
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
  const openActivityConversation = (actionId: string, reminderDay?: ScheduledReminderDay, words?: string) => {
    // The guided check-in always works, also when the chat is away or still answering.
    if (!waveConversation.available || waveConversation.busy) {
      openActivityCheckIn(actionId, reminderDay);
      return;
    }
    void switchTask(() => {
      clearPanelFlow();
      setRecordingRequested(false);
      setOpen(true);
      void waveConversation.send({ message: words ?? 'Open an activity check-in', quiet: !words,
        activityActionId: actionId, timeZone: reminderDay?.time_zone });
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
  const practiceSaved = () => setEntryVersion(value => value + 1);
  const clearPanelFlow = useCallback(() => {
    ++moodRequest.current;
    setFinishing(false);
    setMoodOpening(false);
    setMoodOpenError(null);
    setPracticeSession(null);
    setMoodSession(null);
    setActivityActionId(null);
    setActivityReminderDay(undefined);
    setTodoAction(null);
    setTodoOccurrenceDate(null);
  }, []);
  /** Show the chat where Moodi just picked up a reminder. */
  const openChat = () => { clearPanelFlow(); setRecordingRequested(false); setOpen(true); };
  const openTodoAction = (action: TodoAction, occurrenceDate?: string | null) => switchTask(() => {
    clearPanelFlow(); setTodoAction(action); setTodoOccurrenceDate(occurrenceDate ?? null); setOpen(true);
  });
  const todoSaved = (action: TodoAction) => {
    setTodoAction(current => current?.id === action.id ? action : current);
    setEntryVersion(value => value + 1);
  };
  const openRecordingPrompt = useCallback(() => switchTask(() => {
    clearPanelFlow(); setRecordingRequested(true); setOpen(true);
  }), [clearPanelFlow, switchTask]);
  const refreshActions = () => setEntryVersion(value => value + 1);
  const resetPanel = () => { waveConversation.reset(); clearPanelFlow(); setOpen(false); setEntryVersion(value => value + 1); };
  return <PanelContext.Provider value={{ practiceSession, practiceStep, setPracticeStep, openPracticeCheckIn, finishCheckIn, finishing, practiceSaved, open, setOpen, openChat, openRecordingPrompt,
    recordingRequested, setRecordingRequested, checkInUntouched, moodSession, activityActionId, activityReminderDay, activityStep, setActivityStep, openMoodCheckIn,
    openActivityCheckIn, openActivityConversation, todoAction, todoOccurrenceDate, openTodoAction, clearPanelFlow, todoSaved,
    resetPanel, entryVersion, moodOpening, moodOpenError, refreshActions, waveConversation }}>{children}</PanelContext.Provider>;
}
export function useMoodiPanel() {
  const value = useContext(PanelContext);
  if (!value) throw new Error('Moodi panel provider is missing');
  return value;
}
