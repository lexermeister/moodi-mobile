import { createContext, useCallback, useContext, useLayoutEffect, useRef, useState, type PropsWithChildren } from 'react';
import { Alert } from '@/ui/alert';
import { openDailyMoodEntry, openMoodReminder } from '../actions/actionsApi';
import type { RatingAction, RatingEntry } from '../actions/actionTypes';
import type { ActivityFlowStep } from '../actions/ActivityActionFlow';
import type { MoodReminder } from '../actions/moodReminderDomain';
import { canReportTodoDate, todoDone, todoReportDate } from '../actions/todoDates';
import { todoTitle, type TodoAction } from '../actions/todoTypes';
import type { ScheduledReminderDay } from '../reminders/reminderTypes';
import { useWaveConversation } from './useWaveConversation';
import type { WaveLine, WaveTool } from './waveConversation';
import { moodReceipt, todoReceipt } from './waveReceipt';
import { savedLine } from './waveTool';

type MoodSession = { action: RatingAction; draft?: RatingEntry; reminder?: MoodReminder };
/** Opens a check-in inside the chat instead of on its own screen. `words` are what the person tapped, shown as theirs. */
export type InChat = { words?: string };
type PanelState = {
  practiceSession: { actionId: string; attemptId?: string; reminderDay?: ScheduledReminderDay } | null;
  openPracticeCheckIn: (actionId: string, attemptId?: string, reminderDay?: ScheduledReminderDay, inChat?: InChat) => void;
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
  standaloneFolded: boolean;
  dismissCheckIn: () => void;
  resumeStandalone: () => void;
  moodSession: MoodSession | null;
  activityActionId: string | null;
  activityReminderDay: ScheduledReminderDay | undefined;
  activityStep: ActivityFlowStep;
  setActivityStep: (step: ActivityFlowStep) => void;
  openMoodCheckIn: (session: MoodSession, inChat?: InChat) => Promise<boolean>;
  moodOpening: boolean;
  moodOpenError: string | null;
  openActivityCheckIn: (actionId: string, reminderDay?: ScheduledReminderDay) => void;
  openActivityConversation: (actionId: string, reminderDay?: ScheduledReminderDay, words?: string) => void;
  todoAction: TodoAction | null;
  todoOccurrenceDate: string | null;
  openTodoAction: (action: TodoAction, occurrenceDate?: string | null, inChat?: InChat) => void;
  /** The chat message the open check-in lives in, or null when it has its own screen. */
  chatTool: string | null;
  /** Something is half done, wherever it is shown. A check-in waiting untouched in the chat holds nothing up. */
  checkInOpen: boolean;
  /** The check-in holds answers or a save in progress. */
  toolStarted: boolean;
  setToolStarted: (started: boolean) => void;
  /** The check-in in the chat says how to put itself away. It resolves to false while its answers are not stored. */
  onLeaveTool: (leave: (() => Promise<boolean>) | null) => void;
  /** Ends the check-in in the chat with its own lines and refreshes everything that lists it. */
  finishTool: (lines: WaveLine[]) => void;
  clearPanelFlow: () => void;
  todoSaved: (action: TodoAction) => void;
  resetPanel: () => void;
  waveConversation: ReturnType<typeof useWaveConversation>;
  entryVersion: number;
};
const PanelContext = createContext<PanelState | null>(null);
export function MoodiPanelProvider({ children }: PropsWithChildren) {
  const waveConversation = useWaveConversation();
  const { startTool, resumeTool, endTool, closeTool, foldTool } = waveConversation;
  // Kept beside the session, not read from the messages: a check-in must never flash up on its own screen in between.
  const [chatTool, setChatTool] = useState<string | null>(null);
  const [toolStarted, setToolStarted] = useState(false);
  const leaveTool = useRef<(() => Promise<boolean>) | null>(null);
  const onLeaveTool = useCallback((leave: (() => Promise<boolean>) | null) => { leaveTool.current = leave; }, []);
  const [practiceSession, setPracticeSession] = useState<{ actionId: string; attemptId?: string; reminderDay?: ScheduledReminderDay } | null>(null);
  const [standaloneFolded, setStandaloneFolded] = useState(false);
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
  const session = practiceSession ?? moodSession ?? activityActionId ?? todoAction?.id;
  const shown = useRef({ chatTool, standaloneFolded, session });
  useLayoutEffect(() => { shown.current = { chatTool, standaloneFolded, session }; }, [chatTool, session, standaloneFolded]);
  const setActivityStep = useCallback((step: ActivityFlowStep) => {
    showActivityStep(step);
    if (step === 'saved') setEntryVersion(value => value + 1);
  }, []);
  const unfinished = toolStarted || Boolean(activityActionId && activityStep !== 'agreement' && activityStep !== 'saved');
  const waiting = Boolean(chatTool) && !open && !unfinished && !practiceSession?.reminderDay;
  const checkInOpen = moodOpening || (!waiting && Boolean(moodSession || practiceSession || activityActionId || todoAction));
  // Ask before replacing answers that the current check-in cannot put away itself.
  const switchTask = useCallback(async <T,>(start: () => T | Promise<T>): Promise<T | undefined> => {
    // A check-in in the chat stores its own draft first, so there is nothing to lose and nothing to ask.
    if (!unfinished || (chatTool && await leaveTool.current?.())) return start();
    return new Promise<T | undefined>((resolve, reject) => {
      Alert.alert('Switch check-ins?', 'Unsaved changes in your open check-in will be lost. Switch anyway?', [
        { text: 'Keep working', style: 'cancel', onPress: () => { setOpen(true); resolve(undefined); } },
        { text: 'Switch', style: 'destructive', onPress: () => { void Promise.resolve().then(start).then(resolve, reject); } },
      ]);
    });
  }, [chatTool, unfinished]);
  const resumeStandalone = () => { setStandaloneFolded(false); setOpen(true); };
  /** The chat has to be there to hold a check-in. Without it the guided screen opens, as from Home. */
  const chatFor = (inChat?: InChat) => waveConversation.status === 'offline' ? undefined : inChat;
  function startInChat(kind: WaveTool['kind'], actionId: string, { words }: InChat) {
    setRecordingRequested(false);
    setToolStarted(false);
    const id = startTool({ kind, actionId }, words);
    setChatTool(id);
    return id;
  }
  /** The same check-in is open already. Home asks for its own screen, so one in the chat has to move there. */
  function comeBack(inChat?: InChat) {
    if (chatTool && !inChat) return false;
    if (chatTool) resumeTool(chatTool, inChat?.words);
    resumeStandalone();
    return true;
  }
  const openMoodCheckIn = async (session: MoodSession, inChat?: InChat) => {
    if (moodSession?.action.id === session.action.id && (!session.reminder ||
      moodSession.draft?.id === session.reminder.entry_id) && comeBack(chatFor(inChat))) return true;
    return (await switchTask(() => loadMood(session, chatFor(inChat)))) === true;
  };
  async function loadMood(session: MoodSession, inChat?: InChat) {
    clearPanelFlow();
    const request = ++moodRequest.current;
    setMoodOpening(true); setOpen(true);
    const tool = inChat && startInChat('mood', session.action.id, inChat);
    try {
      const entry = session.reminder ? await openMoodReminder(session.reminder) : await openDailyMoodEntry(session.action.id);
      if (request !== moodRequest.current) return false;
      if (entry.status === 'confirmed') {
        setEntryVersion(value => value + 1);
        if (tool) { endTool(tool, [savedLine('You’ve already logged today’s mood.', moodReceipt(entry))]); setChatTool(null); }
        else setOpen(false);
        return false;
      }
      // Moods described in words and check-ins from before follow-up questions have steps only the guided screen shows.
      if (tool && (!entry.adaptive || session.action.settings.configuration.input_kind !== 'numeric_0_10')) { endTool(tool); setChatTool(null); }
      setMoodSession({ action: session.action, draft: entry });
      return true;
    } catch (cause) {
      if (request === moodRequest.current) {
        if (tool) { endTool(tool); setChatTool(null); }
        setMoodOpenError(cause instanceof Error ? cause.message : 'Could not open your check-in. Please try again.');
      }
      return false;
    } finally { if (request === moodRequest.current) setMoodOpening(false); }
  }
  const openActivityCheckIn = (actionId: string, reminderDay?: ScheduledReminderDay) => {
    if (activityActionId === actionId && activityReminderDay?.local_date === reminderDay?.local_date &&
        activityReminderDay?.time_zone === reminderDay?.time_zone) { resumeStandalone(); return; }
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
  const openPracticeCheckIn = (actionId: string, attemptId?: string, reminderDay?: ScheduledReminderDay, inChat?: InChat) => {
    if (practiceSession?.actionId === actionId && practiceSession.attemptId === attemptId &&
        practiceSession.reminderDay?.local_date === reminderDay?.local_date &&
        practiceSession.reminderDay?.time_zone === reminderDay?.time_zone && comeBack(chatFor(inChat))) return;
    switchTask(() => {
      clearPanelFlow();
      setPracticeSession({ actionId, attemptId, reminderDay }); setOpen(true);
      const chat = chatFor(inChat);
      if (chat) startInChat('practice', actionId, chat);
    });
  };
  const finishCheckIn = () => {
    if (shown.current.session !== session) return;
    setFinishing(true);
    if (!shown.current.standaloneFolded) setOpen(false);
    setEntryVersion(value => value + 1);
  };
  const practiceSaved = () => setEntryVersion(value => value + 1);
  const clearPanelFlow = useCallback(() => {
    ++moodRequest.current;
    setFinishing(false);
    setStandaloneFolded(false);
    setMoodOpening(false);
    setMoodOpenError(null);
    setPracticeSession(null);
    setMoodSession(null);
    setActivityActionId(null);
    setActivityReminderDay(undefined);
    setTodoAction(null);
    setTodoOccurrenceDate(null);
    setToolStarted(false);
    setChatTool(null);
    closeTool();
  }, [closeTool]);
  const dismissCheckIn = useCallback(() => {
    if (finishing || standaloneFolded) return;
    if (unfinished) {
      if (chatTool) foldTool();
      else setStandaloneFolded(true);
    } else if (chatTool || practiceSession || moodSession || activityActionId || todoAction || moodOpening || moodOpenError) {
      clearPanelFlow();
    }
  }, [activityActionId, chatTool, clearPanelFlow, finishing, foldTool, moodOpenError, moodOpening, moodSession,
    practiceSession, standaloneFolded, todoAction, unfinished]);
  const finishTool = useCallback((lines: WaveLine[]) => {
    if (!chatTool || shown.current.chatTool !== chatTool) return;
    endTool(chatTool, lines);
    clearPanelFlow();
    setEntryVersion(value => value + 1);
  }, [chatTool, clearPanelFlow, endTool]);
  /** Show the chat where Moodi just picked up a reminder. */
  const openChat = () => { clearPanelFlow(); setRecordingRequested(false); setOpen(true); };
  const openTodoAction = (action: TodoAction, occurrenceDate?: string | null, inChat?: InChat) => {
    // The chat asks about one day. When there is none to report, the guided screen lets the person pick a date.
    const { date, today } = todoReportDate(action, occurrenceDate);
    const chat = canReportTodoDate(action, date, today, occurrenceDate) ? chatFor(inChat) : undefined;
    if (todoAction?.id === action.id && todoOccurrenceDate === (occurrenceDate ?? null) && comeBack(chat)) return;
    void switchTask(() => {
      clearPanelFlow(); setOpen(true);
      if (chat && todoDone(action, date)) {
        endTool(startInChat('todo', action.id, chat), [savedLine(`“${todoTitle(action.title, action.settings.exact_task)}” is already done.`,
          todoReceipt(action, action.schedule?.repeat ? date : null))]);
        setChatTool(null);
        return;
      }
      setTodoAction(action); setTodoOccurrenceDate(occurrenceDate ?? null);
      if (chat) startInChat('todo', action.id, chat);
    });
  };
  const todoSaved = (action: TodoAction) => {
    if (shown.current.session === action.id && shown.current.standaloneFolded) clearPanelFlow();
    else setTodoAction(current => current?.id === action.id ? action : current);
    setEntryVersion(value => value + 1);
  };
  const openRecordingPrompt = useCallback(() => switchTask(() => {
    clearPanelFlow(); setRecordingRequested(true); setOpen(true);
  }), [clearPanelFlow, switchTask]);
  const refreshActions = () => setEntryVersion(value => value + 1);
  const resetPanel = () => { waveConversation.reset(); clearPanelFlow(); setOpen(false); setEntryVersion(value => value + 1); };
  return <PanelContext.Provider value={{ practiceSession, openPracticeCheckIn, finishCheckIn, finishing, practiceSaved, open, setOpen, openChat, openRecordingPrompt,
    recordingRequested, setRecordingRequested, standaloneFolded, dismissCheckIn, resumeStandalone, moodSession, activityActionId, activityReminderDay, activityStep, setActivityStep, openMoodCheckIn,
    openActivityCheckIn, openActivityConversation, todoAction, todoOccurrenceDate, openTodoAction, clearPanelFlow, todoSaved,
    resetPanel, chatTool, checkInOpen, toolStarted, setToolStarted, onLeaveTool, finishTool, entryVersion, moodOpening, moodOpenError, refreshActions, waveConversation }}>{children}</PanelContext.Provider>;
}
export function useMoodiPanel() {
  const value = useContext(PanelContext);
  if (!value) throw new Error('Moodi panel provider is missing');
  return value;
}
