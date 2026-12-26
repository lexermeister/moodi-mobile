import { useRouter } from 'expo-router';
import { useState } from 'react';
import type { ActionKind } from '@/ui/ActionIcon';
import { getRatingAction, invalidateActionReads, listActions } from '../actions/actionsApi';
import { activityTitle } from '../actions/actionPresentation';
import { usePendingCheckIns } from '../actions/PendingCheckIns';
import { isBreathing, practiceTitle } from '../actions/practiceFlowDomain';
import { todoOccurrenceDate, todoStatus } from '../actions/todoDates';
import { isTodoAction, todoTitle } from '../actions/todoTypes';
import { useMoodCheckInOpener, useScheduledCheckInOpeners } from '../actions/useCheckInOpeners';
import { useLocalDay } from '../actions/useLocalDay';
import { sortedSessions } from '../journey/sessionPresentation';
import { useSessionReviewStatus } from '../journey/useSessionReviewStatus';
import { useUpcomingSessionSchedule } from '../journey/useUpcomingSessionSchedule';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useInAppReminders } from '../reminders/InAppReminderProvider';
import { useMoodiPanel } from './MoodiPanel';
import type { WaveDestination, WaveReminderRef } from './waveConversation';
import { receiptSummary, type WaveReceipt } from './waveReceipt';
import { nextSessionDay, waveSuggestions, type WaveSuggestion } from './waveSuggestions';

export type WaitingItem = { key: string; kind: ActionKind; title: string; detail?: string; open: () => void };

/** What Moodi can open from the chat. Suggestions, the tools menu and replies all go through here to the same screens. */
export function useWaveTools(onRecord: () => void) {
  const { entryVersion, setOpen, refreshActions, openActivityCheckIn, openPracticeCheckIn, openMoodCheckIn, openTodoAction } = useMoodiPanel();
  const { openGuided } = useInAppReminders();
  const router = useRouter();
  const library = useSharedRecordingLibrary();
  const day = useLocalDay();
  const [opened, setOpened] = useState(() => ({ count: 0, now: new Date() }));
  const [openError, setOpenError] = useState<string | null>(null);
  const pending = usePendingCheckIns(entryVersion + opened.count);
  const nextSession = useUpcomingSessionSchedule();
  const latest = sortedSessions(library.recordings)[0];
  const review = useSessionReviewStatus(latest);
  const mood = useMoodCheckInOpener(pending.mood, pending.refreshKey);
  const { openActivity, openPractice } = useScheduledCheckInOpeners();

  const moods = pending.mood.data?.items ?? [];
  const activities = pending.activities.data ?? [];
  const practices = pending.practices.data ?? [];
  const overdue = (action: typeof pending.todos[number]) => todoStatus(action, day) === 'overdue';
  const schedule = nextSession.schedule ?? null;
  const suggestions = waveSuggestions({
    now: opened.now, schedule, needsReview: review.needsReview,
    mood: moods.map(({ action, draft }) => ({ id: action.id, draft: Boolean(draft) })),
    activities: activities.map(({ action }) => ({ id: action.id, title: activityTitle(action.settings) })),
    practices: practices.map(({ action, latest: attempt }) => ({ id: action.id, breathing: isBreathing(action.settings),
      draft: attempt?.status === 'draft' })),
    todos: pending.todos.map(action => ({ id: action.id, title: todoTitle(action.title, action.settings.exact_task),
      overdue: overdue(action) })),
  });
  const waiting: WaitingItem[] = [
    ...moods.map(({ action, draft }): WaitingItem => ({ key: action.id, kind: 'mood',
      title: draft ? 'Finish my mood check-in' : 'Record my mood', open: () => void mood.open(action) })),
    ...activities.map(({ action }): WaitingItem => ({ key: action.id, kind: 'activity', title: activityTitle(action.settings),
      open: () => openActivity(action, activityTitle(action.settings)) })),
    ...practices.map(({ action }): WaitingItem => ({ key: action.id, kind: 'practice', title: practiceTitle(action.settings),
      open: () => openPractice(action) })),
    ...pending.todos.map((action): WaitingItem => ({ key: action.id, kind: 'todo',
      title: todoTitle(action.title, action.settings.exact_task), detail: overdue(action) ? 'Overdue' : undefined,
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

  function openSuggestion({ target, label }: WaveSuggestion) {
    switch (target.kind) {
      case 'record': onRecord(); break;
      case 'review': openReview(); break;
      case 'prepare': prepare(); break;
      case 'activity': {
        const item = activities.find(({ action }) => action.id === target.id);
        if (item) openActivity(item.action, label);
        break;
      }
      default: waiting.find(item => item.key === target.id)?.open();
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
    incomplete: pending.settled && !pending.ready,
    retry: pending.retry,
    hasSession: Boolean(latest),
    needsReview: review.needsReview === true,
    sessionLabel: nextSessionDay(schedule, opened.now)?.label,
    error: mood.error ?? openError,
    clearError() { mood.clearError(); setOpenError(null); },
    saved() { invalidateActionReads(); refreshActions(); },
    /** Read everything again on the tap that opens Moodi. */
    refresh() {
      setOpened(({ count }) => ({ count: count + 1, now: new Date() }));
      nextSession.retry();
      if (review.error) review.retry();
    },
  };
}

export type WaveTools = ReturnType<typeof useWaveTools>;
