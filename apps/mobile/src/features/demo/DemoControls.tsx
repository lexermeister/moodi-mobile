import { usePathname, useRouter } from 'expo-router';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { EntrySheet } from '@/ui/EntrySheet';
import { theme } from '@/ui/theme';
import { invalidateActionReads } from '../actions/actionsApi';
import { useLocalDay } from '../actions/useLocalDay';
import { recordingHandoffState } from '../journey/sessionPresentation';
import { localCalendarDate } from '../journey/upcomingSessionDateTime';
import { MAYA } from '../recordings/demoTranscripts';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useDemoReset } from '../shell/useDemoReset';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { advanceDemo, hasDemoControls, loadDemoCycle, simulateDemoWeek, useDemoCycle } from './demoCycle';
import { demoMoment, demoStep, type DemoAction } from './demoSteps';
import { useAppMinute } from './useAppMinute';
import { watchWorkspaceWrites } from './workspaceSession';

const working: Record<DemoAction, string> = {
  load: 'Loading…', advance: 'Sending the reminder…', simulate: 'Filling in the week…', prepare: 'Opening…',
};
let visible = false;
const listeners = new Set<() => void>();
function showPanel(next: boolean) {
  if (next === visible) return;
  visible = next;
  listeners.forEach(listener => listener());
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function useVisible() {
  return useSyncExternalStore(subscribe, () => visible, () => false);
}

/** The phone has no DOM portal. Keep the same guest cycle current and display its controls in a native sheet. */
export function DemoControls() {
  const cycle = useDemoCycle();
  const shown = useVisible();
  const pathname = usePathname();
  const { entryVersion, open } = useMoodiPanel();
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
    const state = AppState.addEventListener('change', next => {
      if (next === 'active') refresh();
    });
    return () => { clearTimeout(timer); stop(); state.remove(); };
  }, [enabled, entryVersion, pathname]);

  useEffect(() => { if (!enabled || open) showPanel(false); }, [enabled, open]);
  return enabled && cycle && shown && !open ? <DemoPanel /> : null;
}

function DemoPanel() {
  const cycle = useDemoCycle()!;
  const router = useRouter();
  const panel = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const { confirmReset, resetting } = useDemoReset();
  const now = useAppMinute();
  const [busy, setBusy] = useState<DemoAction>();
  const [result, setResult] = useState<string>();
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
        showPanel(false);
        panel.openChat();
      } else if (action === 'prepare') {
        showPanel(false);
        visit('/journey/pre-session-insights?fromWave=1');
      } else if (action === 'simulate') {
        await simulateDemoWeek();
        refreshApp();
        showPanel(false);
        visit('/journey');
      } else if (cycle.next_reminder) {
        const delivered = await advanceDemo(cycle.next_reminder);
        refreshApp();
        visit('/moodi');
        if (delivered) showPanel(false);
        else setResult('Moodi had no reminder to send for this one. The action is still on Today.');
      }
    } catch (error) {
      setResult(error instanceof Error ? error.message : 'The demo could not continue. Please try again.');
    } finally {
      running.current = false;
      setBusy(undefined);
    }
  }
  return <EntrySheet title="Demo controls" doneLabel="Close demo controls" closeLabel="Hide"
    onClose={() => { if (!running.current && !resetting) showPanel(false); }}>
    <View style={styles.time}>
      <Text style={typography.caption}>{cycle.offset_seconds ? 'Demo time' : 'Real time'}</Text>
      <Text style={typography.detail}>{demoMoment(new Date(now))}</Text>
    </View>
    <Text style={typography.body}>{step.text}</Text>
    {step.actions.map((action, index) => <Button key={action.id} secondary={index > 0}
      label={busy === action.id ? working[action.id] : action.label}
      disabled={blocked || !action.ready} onPress={() => void run(action.id)} />)}
    {result ? <Text accessibilityRole="alert" style={typography.secondary}>{result}</Text> : null}
    <Text style={typography.caption}>Fictional demo, this workspace only. Reminders appear inside the app.</Text>
    <Button variant="tertiary" label={resetting ? 'Starting over…' : 'Start over'} disabled={blocked} onPress={confirmReset} />
  </EntrySheet>;
}

export function DemoControlsButton() {
  const cycle = useDemoCycle();
  const shown = useVisible();
  const today = useLocalDay();
  if (!cycle || !hasDemoControls()) return null;
  const day = cycle.offset_seconds
    ? localCalendarDate(today).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : undefined;
  return <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }}
    accessibilityLabel={day ? 'Demo controls, demo date ' + day : 'Demo controls'}
    onPress={() => { void loadDemoCycle().catch(() => {}); showPanel(!shown); }} style={styles.toggle}>
    <Text style={styles.label}>Demo{day ? ' · ' + day : ''}</Text>
  </Pressable>;
}
const styles = StyleSheet.create({
  time: { backgroundColor: theme.colors.soft, borderRadius: theme.radius.button, padding: theme.spacing.medium, gap: theme.spacing.tiny },
  toggle: { minHeight: theme.control.target, justifyContent: 'center', paddingHorizontal: theme.spacing.small },
  label: { ...theme.type.secondary, fontWeight: '600', color: theme.colors.accent },
});
