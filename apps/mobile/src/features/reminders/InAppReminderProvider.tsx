import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type PropsWithChildren } from 'react';
import { usePathname, useRouter } from 'expo-router';
import { listMoodReminders } from '../actions/actionsApi';
import { getActionResetVersion, subscribeToActionReset } from '../actions/actionReadCache';
import { formatMoodOpening } from '../actions/moodPreparationDomain';
import { reminderDismissalScope } from '../demo/workspaceSession';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { loadReminderCheckIn } from './loadReminderCheckIn';
import { currentReminders, dismissalLifetime, nextReminder, type Dismissals, type ReminderFeed } from './inAppReminderDomain';

import { loadReminderDismissals, reminderKey, saveReminderDismissal, subscribeToReminderDismissals, watchReminderForeground } from './reminderEnvironment';

type Snapshot = { feed: ReminderFeed; keys: Record<string, string>; reset: number; entry: number };
type ReminderContextValue = {
  feed?: ReminderFeed;
  banner?: { text: string; key: string };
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
        const feed = await listMoodReminders(request.signal);
        const keys = Object.fromEntries(await Promise.all(feed.reminders.map(async reminder =>
          [reminder.id, await reminderKey(scope, reminder.id)])));
        if (!disposed && !request.signal.aborted && reset === getActionResetVersion()) {
          setSnapshot({ feed, keys, reset, entry: panel.entryVersion });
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
  const banner = dismissals && !busy && (selected || preview) ? {
    key: selected?.id ?? 'preview',
    text: selected ? formatMoodOpening(selected.text, selected.time_zone) : 'Take a moment to reflect on how your day has been.',
  } : undefined;

  function markDismissed(key: string | undefined) {
    if (!key) return;
    const expiry = Date.now() + dismissalLifetime;
    setDismissals(previous => ({ ...previous, [key]: expiry }));
    saveReminderDismissal(key, expiry);
  }

  function dismiss() {
    if (selected) markDismissed(current?.keys[selected.id]);
    setPreviewReset(undefined);
    setError(null);
  }

  async function open() {
    if (openingRef.current || busyRef.current || (!selected && !preview)) return;
    openingRef.current = true;
    setOpening(true);
    setError(null);
    try {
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
    } catch {
      setError('Could not open the check-in. Please try again.');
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
