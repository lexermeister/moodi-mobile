import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { ActionsApiError, listReminders, openRecurringReminder, openSessionReminder, openTodoReminder, type SessionReminderCard } from '../actions/actionsApi';
import { getActionResetVersion, subscribeToActionReset } from '../actions/actionReadCache';
import { todoTitle } from '../actions/todoTypes';
import { formatMoodOpening } from '../actions/moodPreparationDomain';
import { reminderDismissalScope } from '../demo/workspaceSession';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { loadReminderCheckIn } from './loadReminderCheckIn';
import { currentReminders, dismissalLifetime, nextReminder, type Dismissals, type ReminderFeed } from './inAppReminderDomain';

import type { ActionReminder } from './reminderTypes';
import { loadReminderDismissals, reminderKey, saveReminderDismissal, subscribeToReminderDismissals, watchReminderForeground } from './reminderEnvironment';

type Snapshot = { feed: ReminderFeed; actions: ActionReminder[]; session?: SessionReminderCard; keys: Record<string, string>; reset: number; entry: number; receivedAt: number };
type ReminderContextValue = {
  feed?: ReminderFeed;
  banner?: { text: string; key: string; title: string; openLabel: string };
  opening: boolean;
  testing: boolean;
  error: string | null;
  dismiss: () => void;
  open: () => Promise<void>;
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
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [dismissals, setDismissals] = useState<Dismissals>();
  const [previewReset, setPreviewReset] = useState<number>();
  const [testingReset, setTestingReset] = useState<number>();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = panel.open || panel.finishing || panel.moodOpening || Boolean(panel.moodSession || panel.activityActionId ||
    panel.practiceSession || panel.todoAction) || library.hasActiveSession || library.isBusy;
  const busyRef = useRef(busy);
  const openingRef = useRef(false);
  useEffect(() => { busyRef.current = busy; }, [busy]);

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
          setSnapshot({ feed, actions, session, keys, reset, entry: panel.entryVersion, receivedAt: Date.now() });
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
  const selected = real ?? (preview ? reminders[0] : undefined);
  const action = current && !selected && !preview ? current.actions.find(({ card }) =>
    Date.parse(card.expires_at) > current.receivedAt && !dismissals?.[current.keys[card.id]]
  ) : undefined;
  const actionName = action?.kind === 'todo' && action.card.title === null
    ? todoTitle(null, action.card.text) : action?.card.title ?? action?.card.text;
  const session = !preview && current?.session && Date.parse(current.session.expires_at) > current.receivedAt &&
    !dismissals?.[current.keys[current.session.id]] ? current.session : undefined;
  const label = action?.kind === 'todo' ? 'To-do' : action?.kind === 'activity' ? 'Activity' : 'Practice';
  const banner = dismissals && !busy && (session || selected || action || preview) ? {
    key: session?.id ?? action?.card.id ?? selected?.id ?? 'preview',
    title: session ? 'Session reminder' : action ? `${label} reminder` : 'Time for your check-in',
    openLabel: session ? 'Open pre-session summary' : action ? `Open ${label}` : 'Open check-in',
    text: session ? 'Prepare for your upcoming session.' : actionName ?? (selected ? formatMoodOpening(selected.text, selected.time_zone)
      : 'Take a moment to reflect on how your day has been.'),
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

  async function open() {
    if (openingRef.current || busyRef.current || (!session && !action && !selected && !preview)) return;
    openingRef.current = true;
    setOpening(true);
    setError(null);
    try {
      if (session) {
        await openSessionReminder(session);
        if (reset !== getActionResetVersion() || busyRef.current) return;
        markDismissed(current?.keys[session.id]);
        router.navigate('/journey/pre-session-insights');
        return;
      }
      if (action?.kind === 'todo') {
        const todo = await openTodoReminder(action.card);
        if (reset !== getActionResetVersion() || busyRef.current) return;
        panel.openTodoAction(todo);
        markDismissed(current?.keys[action.card.id]);
        return;
      }
      if (action) {
        const card = await openRecurringReminder(action);
        if (reset !== getActionResetVersion() || busyRef.current) return;
        const day = { local_date: card.local_date, time_zone: card.time_zone };
        if (action.kind === 'activity') panel.openActivityCheckIn(card.action_id, day);
        else panel.openPracticeCheckIn(card.action_id, undefined, day);
        markDismissed(current?.keys[card.id]);
        return;
      }
      const checkIn = await loadReminderCheckIn(selected, preview);
      const key = checkIn?.reminder ? await reminderKey(scope, checkIn.reminder.id) : undefined;
      if (reset !== getActionResetVersion() || busyRef.current) return;
      if (checkIn) {
        if (await panel.openMoodCheckIn(checkIn)) {
          markDismissed(key);
          setPreviewReset(undefined);
        }
        return;
      }

      dismiss();
      router.navigate('/moodi');
    } catch (cause) {
      if ((session || action) && cause instanceof ActionsApiError && cause.status === 410) dismiss();
      else setError(session ? 'Could not open the summary. Please try again.' : action ? 'Could not open the action. Please try again.' : 'Could not open the check-in. Please try again.');
    } finally {
      openingRef.current = false;
      setOpening(false);
      setRefresh(value => value + 1);
    }
  }

  function test() {
    if (timer.current) return;
    setTestingReset(reset);
    setError(null);
    timer.current = setTimeout(() => {
      timer.current = undefined;
      setTestingReset(undefined);
      setPreviewReset(reset);
      setRefresh(value => value + 1);
    }, 2000);
  }

  return <ReminderContext.Provider value={{ feed: current?.feed, banner, opening, testing, error, dismiss, open, test }}>
    {children}
  </ReminderContext.Provider>;
}

export function useInAppReminders() {
  const value = useContext(ReminderContext);
  if (!value) throw new Error('In-app reminder provider is missing');
  return value;
}
