import { useRouter } from 'expo-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ActionKind } from '@/ui/ActionIcon';
import { getRatingAction, invalidateActionReads, listActions, listConfirmedActions } from '../actions/actionsApi';
import { getActionResetVersion } from '../actions/actionReadCache';
import { actionKinds, actionTitle, activityTitle } from '../actions/actionPresentation';
import { isBreathing, practiceTitle } from '../actions/practiceFlowDomain';
import { homeActionLimit, homeRows, isOneOffTodo, type NextRow } from '../actions/homeRows';
import { nextActionSubtitle } from '../actions/UpcomingActionOverview';
import { todoOccurrenceDate, todoScheduleLabel, todoStatus } from '../actions/todoDates';
import { isTodoAction, todoTitle } from '../actions/todoTypes';
import { useMoodCheckInOpener, useScheduledCheckInOpeners } from '../actions/useCheckInOpeners';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { useLocalDay } from '../actions/useLocalDay';
import { sessionStage } from '../journey/sessionStage';
import { sortedSessions } from '../journey/sessionPresentation';
import { calendarDateValue } from '../journey/upcomingSessionDateTime';
import { useSessionReviewStatus } from '../journey/useSessionReviewStatus';
import { useUpcomingSessionSchedule } from '../journey/useUpcomingSessionSchedule';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useInAppReminders } from '../reminders/InAppReminderProvider';
import { loadWaveCheckIns, loadWaveCheckInStatus } from './loadWaveCheckIns';
import { useMoodiPanel } from './MoodiPanel';
import { waveCheckInDay, waveCheckInDetail, type WaveCheckInAction, type WaveCheckInStatus } from './waveCheckInEligibility';
import type { WaveDestination, WaveReminderRef } from './waveConversation';
import { receiptSummary, type WaveReceipt } from './waveReceipt';
import { nextSessionDay, waveSuggestions, type WaveSuggestion } from './waveSuggestions';
import { appNow } from '../demo/appClock';

export type WaitingItem = { key: string; kind: ActionKind; title: string; detail?: string; open: () => void };

function suggested<T extends WaveCheckInAction>(items: readonly { action: T; suggestion: WaveCheckInStatus | null }[]) {
  return items.flatMap(({ action, suggestion: status }) => status ?
    [{ action, id: action.id, status, detail: waveCheckInDetail(action, status) }] : []);
}

/** What Moodi can open from the chat. Suggestions, the tools menu and replies all go through here to the same check-ins. */
export function useWaveTools(onRecord: () => void) {
  const { open, entryVersion, setOpen, refreshActions, openActivityCheckIn, openPracticeCheckIn, openMoodCheckIn, openTodoAction } = useMoodiPanel();
  const { openGuided } = useInAppReminders();
  const router = useRouter();
  const library = useSharedRecordingLibrary();
  const day = useLocalDay();
  const [opened, setOpened] = useState(() => ({ count: 0, now: appNow() }));
  const [openError, setOpenError] = useState<string | null>(null);
  const [upcoming, setUpcoming] = useState<NextRow | null>(null);
  const opening = useRef<symbol | null>(null);
  const visitToken = useRef<symbol | undefined>(undefined);
  useLayoutEffect(() => {
    visitToken.current = open ? Symbol() : undefined;
  }, [open]);
  function thisVisit() {
    const token = visitToken.current;
    return () => Boolean(token && visitToken.current === token);
  }
  useEffect(() => () => { opening.current = null; }, [open]);
  if (!open && upcoming) setUpcoming(null);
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
    mood: suggested(moods),
    activities: suggested(activities).map(item => ({ ...item, title: activityTitle(item.action.settings) })),
    practices: suggested(practices).map(item => ({ ...item, breathing: isBreathing(item.action.settings) })),
    todos: suggested(todos).map(item => ({ ...item, title: todoTitle(item.action.title, item.action.settings.exact_task) })),
  });
  const selection = verified && homeRows(verified.homeOpen, verified.homeRest, {
    localDay: calendarDateValue(checkedAt), now: checkedAt,
    limit: homeActionLimit(library.hasActiveSession, latest && sessionStage(latest).label, review.needsReview, Boolean(review.error)),
  });
  // Only the toolbox uses Home's topped-up list. The suggestion chips above remain immediate.
  const immediate: WaitingItem[] = [
    ...moods.map(({ action, draft, suggestion }): WaitingItem => ({ key: action.id, kind: 'mood',
      title: draft ? 'Finish my mood check-in' : 'Record my mood',
      detail: suggestion ? waveCheckInDetail(action, suggestion) : undefined,
      open: () => void mood.open(action, thisVisit(), { words: draft ? 'Finish my mood check-in' : 'Record my mood' }) })),
    ...activities.map(({ action, suggestion }): WaitingItem => ({ key: action.id, kind: 'activity', title: activityTitle(action.settings),
      detail: suggestion ? waveCheckInDetail(action, suggestion) : undefined,
      open: () => openActivity(action, activityTitle(action.settings)) })),
    ...practices.map(({ action, suggestion }): WaitingItem => ({ key: action.id, kind: 'practice', title: practiceTitle(action.settings),
      detail: suggestion ? waveCheckInDetail(action, suggestion) : undefined,
      open: () => openPractice(action, { words: practiceTitle(action.settings) }) })),
    ...[...todos].sort((a, b) => Number(todoStatus(a.action, day) === 'overdue') - Number(todoStatus(b.action, day) === 'overdue'))
      .map(({ action, suggestion }): WaitingItem => ({ key: action.id, kind: 'todo',
      title: todoTitle(action.title, action.settings.exact_task),
      detail: todoStatus(action, day) === 'overdue' ? 'Overdue' : suggestion ? waveCheckInDetail(action, suggestion) : undefined,
      open: () => openTodoAction(action, todoOccurrenceDate(action), { words: todoTitle(action.title, action.settings.exact_task) }) })),
  ];
  const waiting = [
    ...immediate.filter(item => selection?.due.has(item.key)),
    ...selection?.next.map((row): WaitingItem => {
      const { action, when } = row;
      const early = isOneOffTodo(action);
      const detail = early ? todoScheduleLabel(action, undefined, checkedAt) : nextActionSubtitle(row);
      return { key: action.id, kind: actionKinds[action.type], title: actionTitle(action), detail: [when, detail].filter(Boolean).join(' · '),
        open: () => early ? openTodoAction(action, null, { words: actionTitle(action) }) : setUpcoming(row) };
    }) ?? [],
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
    const shown = [...activities, ...practices, ...moods, ...todos].find(({ action }) => action.id === target.id);
    if (!shown?.suggestion || opening.current) return;
    const { action, suggestion: shownStatus } = shown;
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
      const sameOccurrence = status === shownStatus || (shownStatus === 'early' && status === 'due');
      if (!sameOccurrence || waveCheckInDay(current, appNow()) !== shownDay) {
        setOpenError('That check-in is no longer available.');
        pending.retry();
        return;
      }
      const scheduledDay = current.schedule && { local_date: shownDay, time_zone: current.schedule.time_zone };
      switch (current.type) {
        case 'do_enjoyable_or_meaningful_activity':
          if (status === 'draft' || status === 'early') openActivityCheckIn(current.id, scheduledDay);
          else openActivity(current, label);
          break;
        case 'practise_relaxation_breathing': openPracticeCheckIn(current.id, undefined, scheduledDay, { words: label }); break;
        case 'record_mood': await mood.open(current, () => stillOpening() && waveCheckInDay(current, appNow()) === shownDay, { words: label }); break;
        case 'todo': openTodoAction(current, todoOccurrenceDate(current, tappedAt), { words: label }); break;
      }
    } catch {
      if (stillOpening()) setOpenError('I couldn’t open that. Please try again.');
    } finally {
      if (opening.current === tap) opening.current = null;
    }
  }

  /** `words` are the button someone tapped. A reply that opens something by itself has none. */
  async function openDestination(destination: WaveDestination, id?: string | null, reminder?: WaveReminderRef, words?: string,
    stillHere = thisVisit()) {
    if (!stillHere()) return;
    setOpenError(null);
    const inChat = { words };
    try {
      if (reminder) {
        if (!await openGuided(reminder.reminder_id, inChat, stillHere) && stillHere()) setOpenError('That reminder has passed or changed.');
        return;
      }
      switch (destination) {
        case 'recording': onRecord(); break;
        case 'brief': prepare(); break;
        case 'reminders': openReminders(); break;
        case 'review': openReview(); break;
        case 'activity': if (id) openActivityCheckIn(id); break;
        case 'practice': {
          const action = (await listConfirmedActions()).find(item => item.id === id);
          if (!stillHere()) return;
          if (action?.type === 'practise_relaxation_breathing') openPractice(action, inChat);
          else setOpenError('That action has changed.');
          break;
        }
        case 'mood': {
          if (!id) break;
          const action = await getRatingAction(id);
          if (stillHere()) await openMoodCheckIn({ action }, inChat);
          break;
        }
        case 'todo': {
          const action = (await listActions()).find(item => item.id === id);
          if (stillHere() && action && isTodoAction(action)) openTodoAction(action, todoOccurrenceDate(action), inChat);
          break;
        }
      }
    } catch { if (stillHere()) setOpenError('I couldn’t open that. Please try again.'); }
  }

  function openReceipt(receipt: WaveReceipt) {
    const { entry } = receiptSummary(receipt);
    if (receipt.kind === 'reminder') openReminders();
    else if (entry) { setOpen(false); router.navigate({ pathname: '/journey', params: { entry } }); }
  }

  return {
    suggestions, waiting, upcoming, closeUpcoming: () => setUpcoming(null),
    editUpcoming() {
      if (!upcoming) return;
      setUpcoming(null);
      visit({ pathname: '/actions/[actionId]/schedule', params: { actionId: upcoming.action.id } });
    },
    openSuggestion, openDestination, openReceipt, openReview, prepare, openReminders,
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
