import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { invalidateActionReads } from '../actions/actionsApi';
import { useLocalDay } from '../actions/useLocalDay';
import { recordingHandoffState } from '../journey/sessionPresentation';
import { localCalendarDate } from '../journey/upcomingSessionDateTime';
import { MAYA } from '../recordings/demoTranscripts';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useDemoReset } from '../shell/useDemoReset';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { advanceDemo, hasDemoControls, loadDemoCycle, simulateDemoWeek, useDemoCycle } from './demoCycle';
import { uncoverApp } from './demoPanel';
import { demoMoment, demoStep, type DemoAction } from './demoSteps';
import { useAppMinute } from './useAppMinute';
import { watchWorkspaceWrites } from './workspaceSession';
import { prepareDemoReminderPush } from '../reminders/demoPush';

export const demoPanelCopy = {
  title: 'Demo controls',
  hide: 'Hide',
  footer: 'Fictional demo, this workspace only',
  reset: 'Start over',
  resetting: 'Starting over…',
};

const working: Record<DemoAction, string> = {
  load: 'Loading…', advance: 'Sending the reminder…', simulate: 'Filling in the week…', prepare: 'Opening…',
};

/** Both clients use the same cycle refresh. Only the platform's foreground signal differs. */
export function useDemoRefresh(watchForeground: (refresh: () => void) => () => void) {
  const pathname = usePathname();
  const { entryVersion } = useMoodiPanel();
  const enabled = hasDemoControls();
  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void loadDemoCycle().catch(() => {}); }, 150);
    };
    refresh();
    const stop = watchWorkspaceWrites(refresh);
    const foreground = watchForeground(refresh);
    return () => { clearTimeout(timer); stop(); foreground(); };
  }, [enabled, entryVersion, pathname, watchForeground]);
}

/** The exact same labels, state transitions, navigation, blockers and actions on web and iPhone. */
export function useDemoController() {
  const cycle = useDemoCycle()!;
  const router = useRouter();
  const panel = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const { confirmReset, resetting } = useDemoReset();
  const now = useAppMinute();
  const [busy, setBusy] = useState<DemoAction>();
  const [result, setResult] = useState<{ text: string; failed?: boolean }>();
  const running = useRef(false);
  const sample = library.recordings.find(item => item.demoCase && item.backendRecordingId === cycle.recording_id);
  const step = demoStep(cycle, {
    ownRecording: library.recordings.some(item => !item.demoCase),
    summarizing: Boolean(sample && recordingHandoffState(sample) === 'processing'),
    checkInOpen: panel.checkInOpen || panel.waveConversation.busy,
  });
  const blocked = Boolean(busy) || resetting || library.isBusy || library.hasActiveSession;

  function visit(page: '/moodi' | '/journey' | '/journey/pre-session-insights?fromWave=1') {
    panel.setOpen(false);
    if (router.canDismiss()) router.dismissAll();
    router.navigate(page);
  }
  function refreshApp() {
    library.clearRecordingHandoff();
    invalidateActionReads();
    panel.refreshActions();
  }
  async function run(action: DemoAction) {
    if (running.current || blocked || !hasDemoControls() || !step.actions.some(item => item.id === action && item.ready)) return;
    running.current = true;
    setBusy(action);
    setResult(undefined);
    try {
      if (action === 'load') {
        await library.startDemoTranscript(MAYA);
        panel.openChat();
        uncoverApp();
      } else if (action === 'prepare') {
        visit('/journey/pre-session-insights?fromWave=1');
        uncoverApp();
      } else if (action === 'simulate') {
        await simulateDemoWeek();
        refreshApp();
        visit('/journey');
        setResult({ text: 'The week is filled in.' });
        uncoverApp();
      } else if (cycle.next_reminder) {
        const reminder = cycle.next_reminder;
        // Check iOS permission and obtain this device's token before changing the fictional clock.
        const push = await prepareDemoReminderPush();
        const delivered = await advanceDemo(reminder);
        refreshApp();
        visit('/moodi');
        if (delivered && push) {
          await push(reminder);
          setResult({ text: 'Demo push accepted. Tap the iPhone notification to open it.' });
        } else {
          setResult({ text: delivered ? 'Reminder sent. It shows in the app, not as a phone notification.'
            : 'Moodi had no reminder to send for this one. The action is still on Today.' });
        }
        if (delivered) uncoverApp();
      }
    } catch (error) {
      setResult({ failed: true, text: error instanceof Error ? error.message : 'The demo could not continue. Please try again.' });
    } finally {
      running.current = false;
      setBusy(undefined);
    }
  }

  return {
    timeLabel: cycle.offset_seconds ? 'Demo time' : 'Real time', time: demoMoment(new Date(now)),
    text: step.text, actions: step.actions.map(action => ({
      id: action.id, label: busy === action.id ? working[action.id] : action.label,
      disabled: blocked || !action.ready,
    })),
    result, blocked, resetting, confirmReset, run,
  };
}

export function useDemoHeader() {
  const cycle = useDemoCycle();
  const today = useLocalDay();
  const enabled = hasDemoControls();
  const day = cycle?.offset_seconds
    ? localCalendarDate(today).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : undefined;
  return {
    available: Boolean(cycle) && enabled,
    pending: cycle === undefined && enabled,
    label: 'Demo' + (day ? ' · ' + day : ''),
    accessibilityLabel: day ? 'Demo controls, demo date ' + day : 'Demo controls',
  };
}
