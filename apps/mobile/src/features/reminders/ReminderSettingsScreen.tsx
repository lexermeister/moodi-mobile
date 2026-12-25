import { SymbolView } from 'expo-symbols';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Page, typography } from '@/ui/components';
import { ActionIcon } from '@/ui/ActionIcon';
import { theme } from '@/ui/theme';
import { getReminderPreferences, listActionReminderTargets, listRatingActions, setReminderPreference } from '../actions/actionsApi';
import { MoodScheduleScreen } from '../actions/MoodScheduleScreen';
import { isMoodActionEditable } from '../actions/moodSchedule';
import { formatActionCadence } from '../actions/scheduleFormatting';
import { todoTitle } from '../actions/todoTypes';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { activityTitle } from '../actions/actionPresentation';
import { practiceTitle } from '../actions/practiceFlowDomain';
import { IosPushSettings } from './IosPushSettings';
import { RecurringReminderEditor } from './RecurringReminderEditor';
import { ReminderToggle } from './ReminderControls';
import { SessionReminderEditor } from './SessionReminderEditor';
import { TodoReminderEditor } from './TodoReminderEditor';
import type { ReminderCategory, ReminderPreferences } from './reminderTypes';

const icons = {
  sessions: { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' },
  actions: { ios: 'bell', android: 'notifications_none', web: 'notifications_none' },
} as const;
const preferenceLabels: Record<ReminderCategory, string> = { sessions: 'Sessions', check_ins: 'Check-ins', actions: 'Actions' };

function SettingsIcon({ name }: { name: keyof typeof icons | 'mood' }) {
  if (name === 'mood') return <ActionIcon kind="mood" />;
  return <View aria-hidden style={styles.icon}><SymbolView name={icons[name]} size={18} tintColor={theme.colors.accent} /></View>;
}

function ScheduleRow({ title, summary, label = title, icon, expanded, onToggle, children, preload = false }: {
  title: string; summary?: string; label?: string; icon?: keyof typeof icons | 'mood';
  expanded: boolean; onToggle: () => void;
  children: (setSummary: (value: string) => void, visible: boolean) => ReactNode;
  preload?: boolean;
}) {
  const [visited, setVisited] = useState(false);
  const [savedSummary, setSavedSummary] = useState<string>();
  const description = savedSummary ?? summary;
  return <>
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={description}
      aria-expanded={expanded} onPress={() => { setVisited(true); onToggle(); }}
      style={({ pressed }) => [styles.schedule, expanded && styles.expanded, pressed && styles.pressed]}>
      {icon ? <SettingsIcon name={icon} /> : null}
      <View style={styles.copy}>
        <Text style={icon ? typography.card : styles.label}>{title}</Text>
        {description ? <Text style={typography.caption}>{description}</Text> : null}
      </View>
      <View aria-hidden>
        <SymbolView name={expanded
          ? { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }
          : { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }}
          size={18} tintColor={theme.colors.muted}
          fallback={<Text style={typography.caption}>{expanded ? '⌃' : '⌄'}</Text>} />
      </View>
    </Pressable>
    {preload || expanded || visited ? <View style={[styles.editor, !expanded && styles.hidden]}>
      {children(setSavedSummary, expanded)}
    </View> : null}
  </>;
}

async function loadCheckInActions() {
  return (await listRatingActions()).filter(action => isMoodActionEditable(action));
}

export function ReminderSettingsScreen() {
  const router = useRouter();
  const { moodActionId } = useLocalSearchParams<{ moodActionId?: string }>();
  const checkIns = useFocusedActionData(loadCheckInActions);
  const [selectedMood, setSelectedMood] = useState(moodActionId);
  const [expanded, setExpanded] = useState<string>();
  const activeMood = checkIns.data?.find(action => action.id === selectedMood) ?? checkIns.data?.[0];
  const actions = useFocusedActionData(listActionReminderTargets);
  const [preferences, setPreferences] = useState<ReminderPreferences>();
  const [pending, setPending] = useState<ReminderCategory>();
  const [error, setError] = useState('');
  const [failedUpdate, setFailedUpdate] = useState<{ category: ReminderCategory; value: boolean }>();
  const [retry, setRetry] = useState(0);
  const saving = useRef(false);

  useFocusEffect(useCallback(() => {
    if (retry) setError('');
    const controller = new AbortController();
    void getReminderPreferences(controller.signal).then(value => {
      if (!controller.signal.aborted) { setPreferences(value); setError(''); }
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load reminder settings.');
    });
    return () => controller.abort();
  }, [retry]));

  async function update(category: ReminderCategory, value: boolean) {
    if (saving.current) return;
    saving.current = true;
    setPending(category);
    setFailedUpdate(undefined);
    try {
      setPreferences(await setReminderPreference(category, value));
    } catch {
      setFailedUpdate({ category, value });
    } finally {
      saving.current = false;
      setPending(undefined);
    }
  }

  function toggle(id: string) { setExpanded(current => current === id ? undefined : id); }
  const actionCount = actions.data?.length ?? 0;
  const moodSummary = preferences?.check_ins === false ? 'Check-in reminders paused' :
    activeMood?.reminders_enabled ? formatActionCadence(activeMood.settings) :
    activeMood ? 'Reminders off' : checkIns.loading ? undefined : 'No active schedule';

  return <Page title="Reminders" back={{ label: 'Back to Me', onPress: () => router.dismissTo('/me'),
    icon: <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }}
      size={18} tintColor={theme.colors.accent} fallback={<Text style={typography.body}>←</Text>} /> }}>
    <IosPushSettings />
    {failedUpdate ? <View style={styles.feedback}>
      <Text accessibilityRole="alert" style={typography.error}>Couldn’t update reminder settings.</Text>
      <Button label="Retry" variant="tertiary"
        accessibilityLabel={`Retry ${preferenceLabels[failedUpdate.category]} reminder setting`}
        onPress={() => void update(failedUpdate.category, failedUpdate.value)} />
    </View> : null}
    {error ? <View style={styles.feedback}>
      <Text accessibilityRole="alert" style={typography.error}>{error}</Text>
      <Button label="Retry" variant="tertiary" onPress={() => { setError(''); setRetry(version => version + 1); }} />
    </View> : null}
    <View style={styles.group}>
      <ScheduleRow key={`mood:${activeMood?.id}:${preferences?.check_ins}`} title="Record mood" icon="mood" summary={moodSummary}
        expanded={expanded === 'mood'} onToggle={() => toggle('mood')}>
        {setSummary => preferences?.check_ins === false ?
          <Button label="Resume check-in reminders" secondary disabled={pending !== undefined}
            onPress={() => void update('check_ins', true)} /> :
          checkIns.error ? <Button label="Retry check-in schedules" variant="tertiary" onPress={checkIns.retry} /> :
          checkIns.loading ? <ActivityIndicator accessibilityLabel="Loading check-in schedules" color={theme.colors.accent} /> :
          activeMood ? <>
            {checkIns.data && checkIns.data.length > 1 ? checkIns.data.map(action => {
              const selected = action.id === activeMood.id;
              const label = action.settings.start_date ?? action.created_at.slice(0, 10);
              return <Pressable key={action.id} accessibilityRole="button" accessibilityState={{ selected }}
                style={[styles.scheduleChoice, selected && styles.selected]} onPress={() => setSelectedMood(action.id)}>
                <Text style={styles.label}>Record mood · {label}</Text>
              </Pressable>;
            }) : null}
            <MoodScheduleScreen actionId={activeMood.id} embedded onSummaryChange={setSummary} />
          </> : <Text style={typography.secondary}>Confirm a Record mood action to set a schedule.</Text>}
      </ScheduleRow>
      <View style={styles.divider}>
        <ScheduleRow key={`sessions:${preferences?.sessions}`} title="Sessions" icon="sessions" preload={preferences?.sessions === true}
          summary={preferences?.sessions === false ? 'Session reminders paused' : undefined}
          expanded={expanded === 'sessions'} onToggle={() => toggle('sessions')}>
          {setSummary => preferences?.sessions === false ?
            <Button label="Resume session reminders" secondary disabled={pending !== undefined}
              onPress={() => void update('sessions', true)} /> : <SessionReminderEditor onSummaryChange={setSummary} />}
        </ScheduleRow>
      </View>
    </View>
    <View style={styles.group}>
      <View style={styles.groupHeading}>
        <SettingsIcon name="actions" />
        {preferences ? <View style={styles.copy}>
          <ReminderToggle label="Action reminders" detail={preferences.actions
            ? actionCount ? `${actionCount} active ${actionCount === 1 ? 'action' : 'actions'}` : undefined
            : 'Paused'} value={preferences.actions} disabled={pending !== undefined}
            onValueChange={value => void update('actions', value)} />
        </View> : <Text accessibilityRole="header" style={typography.card}>Action reminders</Text>}
      </View>
      {actions.error ? <View style={styles.feedback}>
        <Text accessibilityRole="alert" style={typography.error}>Could not load your actions.</Text>
        <Button label="Retry actions" variant="tertiary" onPress={actions.retry} />
      </View> : actions.loading ? <ActivityIndicator accessibilityLabel="Loading actions" color={theme.colors.accent} /> :
        actions.data?.length ? actions.data.map(action => {
          const title = action.type === 'todo' ? todoTitle(action.title, action.settings.exact_task) :
            action.type === 'practise_relaxation_breathing' ? practiceTitle(action.settings) :
              activityTitle(action.settings);
          return <View key={action.id} style={styles.divider}>
            <ScheduleRow preload title={title} label={`Reminder for ${title}`} expanded={expanded === action.id}
              onToggle={() => toggle(action.id)}>
              {(setSummary, visible) => action.type === 'todo' ?
                <TodoReminderEditor id={action.id} dueDate={action.settings.due_date} onSummaryChange={setSummary}
                  categoryEnabled={preferences?.actions} visible={visible} /> :
                <RecurringReminderEditor action={action} onSummaryChange={setSummary}
                  categoryEnabled={preferences?.actions} visible={visible} />}
            </ScheduleRow>
          </View>;
        }) : <Text style={styles.empty}>Confirmed, active actions will appear here.</Text>}
    </View>
  </Page>;
}

const styles = StyleSheet.create({
  // Clip expanded rows to the card so their background never covers its rounded border.
  group: { borderRadius: theme.radius.card, borderWidth: 1, borderColor: theme.colors.line, overflow: 'hidden',
    backgroundColor: theme.colors.surface },
  groupHeading: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact,
    paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.small, minHeight: 60 },
  schedule: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact,
    paddingHorizontal: theme.spacing.compact, paddingVertical: theme.spacing.compact },
  expanded: { backgroundColor: theme.colors.background },
  pressed: { backgroundColor: theme.colors.soft },
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.line },
  copy: { flex: 1, minWidth: 0, gap: theme.spacing.tiny },
  icon: { width: 36, height: 36, borderRadius: theme.radius.small, backgroundColor: theme.colors.soft,
    alignItems: 'center', justifyContent: 'center' },
  label: { ...theme.type.label, color: theme.colors.ink },
  editor: { backgroundColor: theme.colors.background, padding: theme.spacing.compact, gap: theme.spacing.small },
  scheduleChoice: { minHeight: theme.control.target, paddingHorizontal: theme.spacing.compact,
    borderRadius: theme.radius.small, justifyContent: 'center' },
  selected: { backgroundColor: theme.colors.selected },
  hidden: { display: 'none' },
  feedback: { paddingHorizontal: theme.spacing.compact, alignItems: 'flex-start' },
  empty: { ...typography.secondary, paddingHorizontal: theme.spacing.compact, paddingBottom: theme.spacing.compact },
});
