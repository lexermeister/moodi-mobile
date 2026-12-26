import { usePathname, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { invalidateActionReads } from '../actions/actionsApi';
import { useLocalDay } from '../actions/useLocalDay';
import { recordingHandoffState } from '../journey/sessionPresentation';
import { localCalendarDate } from '../journey/upcomingSessionDateTime';
import { MAYA } from '../recordings/demoTranscripts';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useDemoReset } from '../shell/useDemoReset';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { advanceDemo, loadDemoCycle, simulateDemoWeek, useDemoCycle } from './demoCycle';
import { showDemoPanel, uncoverApp, useDemoPanel } from './demoPanel';
import { demoMoment, demoStep, type DemoAction } from './demoSteps';
import { useAppMinute } from './useAppMinute';
import { watchWorkspaceWrites } from './workspaceSession';
import './DemoControls.web.css';

const working: Record<DemoAction, string> = {
  load: 'Loading…', advance: 'Sending the reminder…', simulate: 'Filling in the week…', prepare: 'Opening…',
};

/** Keeps the demo's date and stage current, and shows its controls beside the phone or under the header. */
export function DemoControls() {
  const cycle = useDemoCycle();
  const { wide, visible } = useDemoPanel();
  const pathname = usePathname();
  const { entryVersion, open } = useMoodiPanel();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void loadDemoCycle().catch(() => {}); }, 150);
    };
    const onReturn = () => { if (document.visibilityState === 'visible') refresh(); };
    refresh();
    const stop = watchWorkspaceWrites(refresh);
    document.addEventListener('visibilitychange', onReturn);
    return () => { clearTimeout(timer); stop(); document.removeEventListener('visibilitychange', onReturn); };
  }, [entryVersion, pathname]);

  const covered = !wide && open;
  useEffect(() => { if (covered) uncoverApp(); }, [covered]);

  const place = cycle && visible && !covered
    ? document.querySelector(wide ? '.moodi-browser-canvas' : '.moodi-phone-app') : null;
  return place ? createPortal(<DemoPanel wide={wide} />, place) : null;
}

function DemoPanel({ wide }: { wide: boolean }) {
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
    checkInOpen: Boolean(panel.moodSession || panel.practiceSession || panel.activityActionId || panel.todoAction ||
      panel.moodOpening || panel.waveConversation.busy),
  });

  const hide = useCallback(() => showDemoPanel(false), []);
  useEffect(() => {
    if (wide) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') hide(); };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [hide, wide]);

  /** Closes what is open, down to the tabs, then shows the page. Going straight there would stack a second set of tabs. */
  function visit(page: '/moodi' | '/journey' | '/journey/pre-session-insights?fromWave=1') {
    panel.setOpen(false);
    if (router.canDismiss()) router.dismissAll();
    router.navigate(page);
  }

  /** Everything on screen was read before time moved, so read it again. The reviewed summary is no longer news. */
  function refreshApp() {
    library.clearRecordingHandoff();
    invalidateActionReads();
    panel.refreshActions();
  }

  async function run(action: DemoAction) {
    if (running.current) return;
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
        setResult({ text: 'The week is filled in. Simulated entries are labelled.' });
        uncoverApp();
      } else if (cycle.next_reminder) {
        const delivered = await advanceDemo(cycle.next_reminder);
        refreshApp();
        visit('/moodi');
        setResult({ text: delivered ? 'Reminder sent. It shows in the app, not as a phone notification.'
          : 'Moodi had no reminder to send for this one. The action is still on Today.' });
        if (delivered) uncoverApp();
      }
    } catch (error) {
      setResult({ failed: true, text: error instanceof Error ? error.message : 'The demo could not continue. Please try again.' });
    } finally {
      running.current = false;
      setBusy(undefined);
    }
  }

  const blocked = Boolean(busy) || resetting || library.isBusy || library.hasActiveSession;
  return <aside className={wide ? 'moodi-demo' : 'moodi-demo moodi-demo-over'} aria-label="Demo controls">
    <header>
      <h2>Demo controls</h2>
      <button type="button" className="moodi-demo-link" onClick={hide}>Hide</button>
    </header>
    <p className="moodi-demo-time">
      <span>{cycle.offset_seconds ? 'Demo time' : 'Real time'}</span>
      <strong>{demoMoment(new Date(now))}</strong>
    </p>
    <p>{step.text}</p>
    {step.actions.map((action, index) => <button key={action.id} type="button"
      className={index ? 'moodi-demo-button' : 'moodi-demo-button moodi-demo-main'}
      disabled={blocked || !action.ready} onClick={() => void run(action.id)}>
      {busy === action.id ? working[action.id] : action.label}
    </button>)}
    <p role="status" className={result?.failed ? 'moodi-demo-error' : 'moodi-demo-result'}>{result?.text}</p>
    <footer>
      <span>Fictional demo, this workspace only</span>
      <button type="button" className="moodi-demo-link" disabled={blocked} onClick={confirmReset}>
        {resetting ? 'Starting over…' : 'Start over'}
      </button>
    </footer>
  </aside>;
}

/** Stays in the header, so hidden controls are one tap away and a moved date is never a secret. */
export function DemoControlsButton() {
  const cycle = useDemoCycle();
  const { visible } = useDemoPanel();
  const today = useLocalDay();
  if (!cycle) return null;
  const day = cycle.offset_seconds
    ? localCalendarDate(today).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : undefined;
  return <button type="button" className="moodi-demo-toggle" aria-expanded={visible}
    aria-label={day ? `Demo controls, demo date ${day}` : 'Demo controls'} onClick={() => showDemoPanel(!visible)}>
    <span>Demo{day ? ` · ${day}` : ''}</span>
  </button>;
}
