import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import type { ActionKind } from '@/ui/ActionIcon';
import { getRatingAction, invalidateActionReads, listActions, listConfirmedActions } from '../actions/actionsApi';
import { getActionResetVersion } from '../actions/actionReadCache';
import { activityTitle } from '../actions/actionPresentation';
import { isBreathing, practiceTitle } from '../actions/practiceFlowDomain';
import { todoOccurrenceDate, todoStatus } from '../actions/todoDates';
import { isTodoAction, todoTitle } from '../actions/todoTypes';
import { scheduledDay, useMoodCheckInOpener, useScheduledCheckInOpeners } from '../actions/useCheckInOpeners';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { useLocalDay } from '../actions/useLocalDay';
import { sortedSessions } from '../journey/sessionPresentation';
import { calendarDateValue } from '../journey/upcomingSessionDateTime';
import { useSessionReviewStatus } from '../journey/useSessionReviewStatus';
import { useUpcomingSessionSchedule } from '../journey/useUpcomingSessionSchedule';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useInAppReminders } from '../reminders/InAppReminderProvider';
import { loadWaveCheckIns, loadWaveCheckInStatus } from './loadWaveCheckIns';
import { useMoodiPanel } from './MoodiPanel';
import { moodCanBeSuggested, todoSuggestion, waveCheckInDay } from './waveCheckInEligibility';
import type { WaveDestination, WaveReminderRef } from './waveConversation';
import { receiptSummary, type WaveReceipt } from './waveReceipt';
import { nextSessionDay, waveSuggestions, type WaveSuggestion } from './waveSuggestions';
import { appNow } from '../demo/appClock';

export type WaitingItem = { key: string; kind: ActionKind; title: string; detail?: string; open: () => void };

/** What Moodi can open from the chat. Suggestions, the tools menu and replies all go through here to the same screens. */
export function useWaveTools(onRecord: () => void) {
  const { open, entryVersion, setOpen, refreshActions, openActivityCheckIn, openPracticeCheckIn, openMoodCheckIn, openTodoAction } = useMoodiPanel();
  const { openGuided } = useInAppReminders();
  const router = useRouter();
  const library = useSharedRecordingLibrary();
  const day = useLocalDay();
  const [opened, setOpened] = useState(() => ({ count: 0, now: appNow() }));
  const [openError, setOpenError] = useState<string | null>(null);
  const opening = useRef<symbol | null>(null);
  useEffect(() => () => { opening.current = null; }, [open]);
  const refreshKey = entryVersion + opened.count;
  const pending = useFocusedActionData(loadWaveCheckIns, `${day}:${refreshKey}`);
  const nextSession = useUpcomingSessionSchedule();
  const latest = sortedSessions(library.recordings)[0];
  const review = useSessionReviewStatus(latest, opened.count);
  const mood = useMoodCheckInOpener(pending, refreshKey);
  const { openActivity, openPractice } = useScheduledCheckInOpeners();

  const verified = pending.settled && !pending.error ? pending.data : undefined;
  const moods = verified?.moods ?? [];
  const activities = verified?.activities ?? [];
  const practices = verified?.practices ?? [];
  const todos = verified?.todos ?? [];
  const now = day === calendarDateValue(opened.now) ? opened.now : appNow();
  const checkedAt = verified?.checkedAt ?? now;
  const schedule = nextSession.schedule ?? null;
  const suggestions = waveSuggestions({
    now, schedule, needsReview: review.needsReview,
    mood: moods.filter(({ action, draft }) => moodCanBeSuggested(action, Boolean(draft), checkedAt))
      .map(({ action, draft }) => ({ id: action.id, draft: Boolean(draft) })),
    activities: activities.filter(item => item.suggestion).map(({ action, suggestion }) =>
      ({ id: action.id, title: activityTitle(action.settings), draft: suggestion === 'draft' })),
    practices: practices.filter(item => item.suggestion).map(({ action, suggestion }) =>
      ({ id: action.id, breathing: isBreathing(action.settings), draft: suggestion === 'draft' })),
    todos: todos.flatMap(action => {
      const due = todoSuggestion(action, checkedAt);
      return due ? [{ id: action.id, title: todoTitle(action.title, action.settings.exact_task), overdue: due === 'overdue' }] : [];
    }),
  });
  const waiting: WaitingItem[] = [
    ...moods.map(({ action, draft }): WaitingItem => ({ key: action.id, kind: 'mood',
      title: draft ? 'Finish my mood check-in' : 'Record my mood', open: () => void mood.open(action) })),
    ...activities.map(({ action }): WaitingItem => ({ key: action.id, kind: 'activity', title: activityTitle(action.settings),
      open: () => openActivity(action, activityTitle(action.settings)) })),
    ...practices.map(({ action }): WaitingItem => ({ key: action.id, kind: 'practice', title: practiceTitle(action.settings),
      open: () => openPractice(action) })),
    ...todos.map((action): WaitingItem => ({ key: action.id, kind: 'todo',
      title: todoTitle(action.title, action.settings.exact_task), detail: todoStatus(action, day) === 'overdue' ? 'Overdue' : undefined,
      open: () => void openTodoAction(action, todoOccurrenceDate(action)) })),
  ];

  /** Leave the sheet for a full screen. */
  function visit(href: Parameters<typeof router.push>[0]) {
    setOpen(false);
    router.push(href);
  }
  function openReview() {
    if (latest) visit({ pathname: '/session/[id]', params: { id: latest.id, fromMoodi: '1' } });
    else visit('/journey');
  }
  const prepare = () => visit({ pathname: '/journey/pre-session-insights', params: { fromWave: '1' } });
  const openReminders = () => visit('/settings/reminders');

  async function openSuggestion({ target, label }: WaveSuggestion) {
    if (!('id' in target)) {
      if (target.kind === 'record') onRecord();
      else if (target.kind === 'review') openReview();
      else prepare();
      return;
    }
    const attempt = [...activities, ...practices].find(({ action }) => action.id === target.id);
    const rating = moods.find(({ action }) => action.id === target.id);
    const todo = todos.find(action => action.id === target.id);
    const action = attempt?.action ?? rating?.action ?? todo;
    const shownStatus = attempt?.suggestion ?? (rating ? (rating.draft ? 'draft' : 'due') : todo && todoSuggestion(todo, checkedAt));
    if (!action || !shownStatus || opening.current) return;
    setOpenError(null);
    const tap = Symbol();
    opening.current = tap;
    const workspace = getActionResetVersion();
    const stillOpening = () => opening.current === tap && workspace === getActionResetVersion();
    try {
      const current = (await listConfirmedActions()).find(item => item.id === action.id);
      if (!stillOpening()) return;
      if (!current || current.revision !== action.revision || current.type !== action.type) {
        setOpenError('That action has changed.');
        pending.retry();
        return;
      }
      const tappedAt = appNow();
      const shownDay = waveCheckInDay(action, checkedAt);
      const status = waveCheckInDay(current, tappedAt) === shownDay ? await loadWaveCheckInStatus(current, tappedAt) : null;
      if (!stillOpening()) return;
      if (status !== shownStatus || waveCheckInDay(current, appNow()) !== shownDay) {
        setOpenError('That check-in is no longer available.');
        pending.retry();
        return;
      }
      switch (current.type) {
        case 'do_enjoyable_or_meaningful_activity':
          if (status === 'draft') openActivityCheckIn(current.id, scheduledDay(current.schedule));
          else openActivity(current, label);
          break;
        case 'practise_relaxation_breathing': openPractice(current); break;
        case 'record_mood': void mood.open(current); break;
        case 'todo': openTodoAction(current, todoOccurrenceDate(current, tappedAt)); break;
      }
    } catch {
      if (stillOpening()) setOpenError('I couldn’t open that. Please try again.');
    } finally {
      if (opening.current === tap) opening.current = null;
    }
  }

  async function openDestination(destination: WaveDestination, id?: string | null, reminder?: WaveReminderRef) {
    setOpenError(null);
    try {
      if (reminder) {
        if (!await openGuided(reminder.reminder_id)) setOpenError('That reminder has passed or changed.');
        return;
      }
      switch (destination) {
        case 'recording': onRecord(); break;
        case 'brief': prepare(); break;
        case 'reminders': openReminders(); break;
        case 'review': openReview(); break;
        case 'activity': if (id) openActivityCheckIn(id); break;
        case 'practice': if (id) openPracticeCheckIn(id); break;
        case 'mood': if (id) await openMoodCheckIn({ action: await getRatingAction(id) }); break;
        case 'todo': {
          const action = (await listActions()).find(item => item.id === id);
          if (action && isTodoAction(action)) await openTodoAction(action, todoOccurrenceDate(action));
          break;
        }
      }
    } catch { setOpenError('I couldn’t open that. Please try again.'); }
  }

  function openReceipt(receipt: WaveReceipt) {
    const { entry } = receiptSummary(receipt);
    if (receipt.kind === 'reminder') openReminders();
    else if (entry) { setOpen(false); router.navigate({ pathname: '/journey', params: { entry } }); }
  }

  return {
    suggestions, waiting, openSuggestion, openDestination, openReceipt, openReview, prepare, openReminders,
    openActions: () => visit('/me'),
    // Suggestions wait for everything they are based on, so none appears or moves under a finger.
    ready: pending.settled && (nextSession.schedule !== undefined || nextSession.loadError) &&
      (review.needsReview !== null || review.error),
    incomplete: pending.settled && Boolean(pending.error || verified?.incomplete),
    retry: pending.retry,
    hasSession: Boolean(latest),
    needsReview: review.needsReview === true,
    sessionLabel: nextSessionDay(schedule, now)?.label,
    error: mood.error ?? openError,
    clearError() { mood.clearError(); setOpenError(null); },
    saved() { invalidateActionReads(); refreshActions(); },
    /** Read everything again on the tap that opens Moodi. */
    refresh() {
      setOpened(({ count }) => ({ count: count + 1, now: appNow() }));
      nextSession.retry();
    },
  };
}

export type WaveTools = ReturnType<typeof useWaveTools>;
