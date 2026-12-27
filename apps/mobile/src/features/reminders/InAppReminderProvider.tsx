import { createContext, useContext, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { Alert } from 'react-native';
import { ActionsApiError, listReminders, openRecurringReminder, openSessionReminder, openTodoReminder } from '../actions/actionsApi';
import { getActionResetVersion, subscribeToActionReset } from '../actions/actionReadCache';
import { todoTitle } from '../actions/todoTypes';
import { formatMoodOpening } from '../actions/moodPreparationDomain';
import { useDemoCycle, useDemoReminder } from '../demo/demoCycle';
import { demoTime } from '../demo/demoSteps';
import { reminderDismissalScope } from '../demo/workspaceSession';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useMoodiPanel, type InChat } from '../shell/MoodiPanel';
import { loadReminderCheckIn } from './loadReminderCheckIn';
import { currentReminders, dismissalLifetime, nextReminder, type Dismissals, type ReminderFeed } from './inAppReminderDomain';

import { sendTestReminder, watchPushReminder } from './pushEnvironment';
import { findReminder, reminderReference, type OpenedReminder } from './reminderHandoff';
import type { ActionReminder, SessionReminderCard } from './reminderTypes';
import { loadReminderDismissals, reminderKey, saveReminderDismissal, subscribeToReminderDismissals, watchReminderForeground } from './reminderEnvironment';
import { appNow } from '../demo/appClock';

type Snapshot = { feed: ReminderFeed; actions: ActionReminder[]; session?: SessionReminderCard; keys: Record<string, string>; reset: number; entry: number; receivedAt: number };
type ReminderContextValue = {
  feed?: ReminderFeed;
  banner?: { text: string; context?: string; key: string; title: string; openLabel: string; demoLabel?: string };
  opening: boolean;
  testing: boolean;
  error: string | null;
  dismiss: () => void;
  open: () => Promise<void>;
  /** Opens a reminder's check-in in the chat, for the same day. False means the reminder no longer applies. */
  openGuided: (id: string, inChat: InChat, stillHere?: () => boolean) => Promise<boolean>;
  test: () => void;
};

const ReminderContext = createContext<ReminderContextValue | null>(null);

export function InAppReminderProvider({ children }: PropsWithChildren) {
  const router = useRouter();
  const pathname = usePathname();
  const panel = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const reset = useSyncExternalStore(subscribeToActionReset, getActionResetVersion, getActionResetVersion);
  const scope = reminderDismissalScope();
  const demoCycle = useDemoCycle();
  const demoSent = useDemoReminder();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [dismissals, setDismissals] = useState<Dismissals>();
  const [previewReset, setPreviewReset] = useState<number>();
  const [testingReset, setTestingReset] = useState<number>();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pushTap, setPushTap] = useState<{ id: string; reset: number }>();
  const [refresh, setRefresh] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = panel.open || panel.finishing || panel.checkInOpen || library.hasActiveSession || library.isBusy;
  const busyRef = useRef(busy);
  const openingRef = useRef(false);
  useEffect(() => { busyRef.current = busy; }, [busy]);
  useEffect(() => watchPushReminder(id => setPushTap({ id, reset })), [reset]);
  const openPush = useEffectEvent((id: string) => {
    setPushTap(undefined);
    void open(id);
  });
  useEffect(() => {
    if (!busy && !opening && pushTap?.reset === reset) {
      // Wait until the tabs are mounted and navigation is ready on cold launch.
      const timer = setTimeout(() => openPush(pushTap.id), 0);
      return () => clearTimeout(timer);
    }
  }, [busy, opening, pushTap, reset]);


  useEffect(() => {
    let controller: AbortController | undefined;
    let disposed = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    let foreground = false;
    async function poll() {
      if (!foreground || controller) return;
      const request = new AbortController();
      controller = request;
      try {
        const { feed, actions, session } = await listReminders(request.signal);
        const keys = Object.fromEntries(await Promise.all([...feed.reminders, ...actions.map(item => item.card), ...(session ? [session] : [])].map(async reminder =>
          [reminder.id, await reminderKey(scope, reminder.id)])));
        if (!disposed && !request.signal.aborted && reset === getActionResetVersion()) {
          setSnapshot({ feed, actions, session, keys, reset, entry: panel.entryVersion, receivedAt: appNow().getTime() });
        }
      } catch {
        // A failed refresh must never interfere with manual check-ins.
        if (!disposed && !request.signal.aborted) setSnapshot(undefined);
      } finally {
        if (controller === request) controller = undefined;
      }
    }
    function stop() {
      foreground = false;
      controller?.abort();
      controller = undefined;
      clearInterval(interval);
      interval = undefined;
    }
    const unsubscribe = watchReminderForeground(() => {
      foreground = true;
      void poll();
      if (!interval) interval = setInterval(() => void poll(), 15_000);
    }, () => {
      stop();
      setSnapshot(undefined);
    });
    return () => {
      disposed = true;
      unsubscribe();
      stop();
    };
  }, [scope, reset, panel.entryVersion, pathname, refresh]);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeToReminderDismissals(values => {
      setDismissals(previous => ({ ...previous, ...values }));
    });
    void loadReminderDismissals().then(values => {
      if (active) setDismissals(previous => ({ ...values, ...previous }));
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  useEffect(() => () => {
    clearTimeout(timer.current);
    timer.current = undefined;
  }, [reset]);

  const preview = previewReset === reset;
  const testing = testingReset === reset;

  const current = snapshot?.reset === reset && snapshot.entry === panel.entryVersion ? snapshot : undefined;
  const reminders = currentReminders(current?.feed);
  const real = nextReminder(reminders, current?.keys ?? {}, dismissals ?? {});
  const actionCards = current?.actions.filter(({ card }) =>
    Date.parse(card.expires_at) > current.receivedAt && !dismissals?.[current.keys[card.id]]) ?? [];
  // The demo controls can move past a reminder nobody opened. Show the one they sent, not the one left waiting.
  const sentAction = actionCards.find(({ kind, card }) => kind === demoSent?.kind && card.action_id === demoSent.action_id);
  const selected = sentAction ? undefined : real ?? (preview ? reminders[0] : undefined);
  const action = sentAction ?? (!selected && !preview ? actionCards[0] : undefined);
  const actionName = action?.kind === 'todo' && action.card.title === null
    ? todoTitle(null, action.card.text) : action?.card.title ?? action?.card.text;
  const session = !preview && current?.session && Date.parse(current.session.expires_at) > current.receivedAt &&
    !dismissals?.[current.keys[current.session.id]] ? current.session : undefined;
  const label = action?.kind === 'todo' ? 'To-do' : action?.kind === 'activity' ? 'Activity' : 'Practice';
  const banner = dismissals && !busy && (session || selected || action || preview) ? {
    key: session?.id ?? action?.card.id ?? selected?.id ?? 'preview',
    title: session ? 'Session reminder' : action ? `${label} reminder` : 'Time for your check-in',
    openLabel: session ? 'Open pre-session summary' : action ? `Open ${label}` : 'Open check-in',
    text: session ? session.text ?? 'Prepare for your upcoming session.' : actionName ?? (selected ? formatMoodOpening(selected.text, selected.time_zone)
      : 'Take a moment to reflect on how your day has been.'),
    context: (session ?? action?.card)?.context || undefined,
    demoLabel: current && demoCycle?.offset_seconds ? `Demo notification · ${demoTime(new Date(current.receivedAt))}` : undefined,
  } : undefined;

  function markDismissed(key: string | undefined) {
    if (!key) return;
    const expiry = Date.now() + dismissalLifetime;
    setDismissals(previous => ({ ...previous, [key]: expiry }));
    saveReminderDismissal(key, expiry);
  }

  function dismiss() {
    const id = session?.id ?? action?.card.id ?? selected?.id;
    if (id) markDismissed(current?.keys[id]);
    setPreviewReset(undefined);
    setError(null);
  }

  async function dismissOpened(id: string) {
    const key = current?.keys[id] ?? await reminderKey(scope, id);
    if (reset === getActionResetVersion()) markDismissed(key);
  }

  /**
   * Opens the check-in in the chat, or on its guided screen without `inChat`. Each one checks the reminder with the
   * server again. False means there was nothing to open.
   */
  async function openScreen(target: OpenedReminder | undefined, { isCurrent, onReady, preview: test = false, inChat }: {
    isCurrent: () => boolean; onReady?: () => void; preview?: boolean; inChat?: InChat;
  }): Promise<boolean> {
    if (target?.kind === 'session') {
      await openSessionReminder(target.card);
      if (!isCurrent()) return true;
      void dismissOpened(target.card.id);
      panel.setOpen(false);
      router.navigate('/journey/pre-session-insights');
      return true;
    }
    if (target?.kind === 'todo') {
      const todo = await openTodoReminder(target.card);
      if (!isCurrent()) return true;
      onReady?.();
      panel.openTodoAction(todo, target.card.local_date, inChat);
      void dismissOpened(target.card.id);
      return true;
    }
    if (target && target.kind !== 'check_in') {
      const card = await openRecurringReminder(target);
      if (!isCurrent()) return true;
      onReady?.();
      const day = { local_date: card.local_date, time_zone: card.time_zone };
      if (target.kind === 'activity') panel.openActivityCheckIn(card.action_id, day);
      else panel.openPracticeCheckIn(card.action_id, undefined, day, inChat);
      void dismissOpened(card.id);
      return true;
    }
    const checkIn = await loadReminderCheckIn(target?.card, test);
    if (!isCurrent()) return true;
    if (!checkIn) return false;
    onReady?.();
    if (await panel.openMoodCheckIn(checkIn, inChat)) {
      if (checkIn.reminder) void dismissOpened(checkIn.reminder.id);
      setPreviewReset(undefined);
    }
    return true;
  }

  async function openGuided(id: string, inChat: InChat, stillHere = () => true) {
    if (openingRef.current) return true;
    openingRef.current = true;
    setOpening(true);
    try {
      const target = findReminder(await listReminders(), id);
      return Boolean(target) && await openScreen(target, { isCurrent: () => stillHere() && reset === getActionResetVersion(), inChat });
    } catch (cause) {
      if (cause instanceof ActionsApiError && cause.status === 410) return false;
      throw cause;
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  }

  async function open(pushId?: string) {
    if (openingRef.current || busyRef.current || (!pushId && !session && !action && !selected && !preview)) return;
    openingRef.current = true;
    setOpening(true);
    setError(null);
    let target: OpenedReminder | undefined = session ? { kind: 'session', card: session } : action ??
      (selected ? { kind: 'check_in', card: selected } : undefined);
    const isCurrent = () => reset === getActionResetVersion() && !busyRef.current;
    const onReady = () => { if (pushId) router.navigate('/moodi'); };

    try {
      if (pushId) {
        const latest = await listReminders();
        if (!isCurrent()) return;
        target = findReminder(latest, pushId);
        if (!target) return;
      }
      if (target && await panel.waveConversation.openReminder(reminderReference(target))) {
        void dismissOpened(target.card.id);
        setPreviewReset(undefined);
        if (!isCurrent()) return;
        onReady();
        panel.openChat();
        return;
      }
      if (!isCurrent()) return;
      if (!await openScreen(target, { isCurrent, onReady, preview: !pushId && preview }) && !pushId) {
        dismiss();
        router.navigate('/moodi');
      }
    } catch (cause) {
      if (pushId) {
        if (!(cause instanceof ActionsApiError) || cause.status !== 410) {
          Alert.alert('Could not open the reminder', 'You can still find it in Moodi.');
        }
      } else if (target && target.kind !== 'check_in' && cause instanceof ActionsApiError && cause.status === 410) {
        dismiss();
      } else {
        setError(target?.kind === 'session' ? 'Could not open the summary. Please try again.' :
          target && target.kind !== 'check_in' ? 'Could not open the action. Please try again.' :
            'Could not open the check-in. Please try again.');
      }
    } finally {
      openingRef.current = false;
      setOpening(false);
      setRefresh(value => value + 1);
    }
  }

  function test() {
    if (timer.current) return;
    if (sendTestReminder) {
      setTestingReset(reset);
      void sendTestReminder().catch(() => false).then(sent => {
        setTestingReset(undefined);
        if (!sent) Alert.alert('Notifications are off',
          'Turn on iPhone push notifications in Settings. They are not available in a guest workspace.');
      });
      return;
    }
    setTestingReset(reset);
    setError(null);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      setTestingReset(undefined);
      setPreviewReset(reset);
      setRefresh(value => value + 1);
    }, 2000);
  }

  return <ReminderContext.Provider value={{ feed: current?.feed, banner, opening, testing, error, dismiss, open: () => open(), openGuided, test }}>
    {children}
  </ReminderContext.Provider>;
}

export function useInAppReminders() {
  const value = useContext(ReminderContext);
  if (!value) throw new Error('In-app reminder provider is missing');
  return value;
}
