import { SymbolView } from 'expo-symbols';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Card, Page, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { getReminderPreferences, listActionReminderTargets, listRatingActions, setReminderPreference } from '../actions/actionsApi';
import { MoodScheduleScreen } from '../actions/MoodScheduleScreen';
import { isMoodActionEditable } from '../actions/moodSchedule';
import { todoTitle } from '../actions/todoTypes';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { practiceTitle } from '../actions/practiceFlowDomain';
import { IosPushSettings } from './IosPushSettings';
import { RecurringReminderEditor } from './RecurringReminderEditor';
import { SessionReminderEditor } from './SessionReminderEditor';
import { TodoReminderEditor } from './TodoReminderEditor';
import { type ReminderCategory, type ReminderPreferences } from './reminderTypes';

const labels: Record<ReminderCategory, string> = { sessions: 'Sessions', check_ins: 'Check-ins', actions: 'Actions' };

function ExpandChevron({ expanded }: { expanded: boolean }) {
  return <View aria-hidden>
    <SymbolView name={expanded
      ? { ios: 'chevron.up', android: 'keyboard_arrow_up', web: 'keyboard_arrow_up' }
      : { ios: 'chevron.down', android: 'keyboard_arrow_down', web: 'keyboard_arrow_down' }}
      size={20} tintColor={theme.colors.muted}
      fallback={<Text style={typography.caption}>{expanded ? '⌃' : '⌄'}</Text>} />
  </View>;
}

async function loadCheckInActions() {
  return (await listRatingActions()).filter(action => isMoodActionEditable(action));
}

export function ReminderSettingsScreen() {
  const router = useRouter();
  const { moodActionId } = useLocalSearchParams<{ moodActionId?: string }>();
  const checkIns = useFocusedActionData(loadCheckInActions);
  const [selectedMood, setSelectedMood] = useState(moodActionId);
  const [moodExpanded, setMoodExpanded] = useState(false);
  const [sessionExpanded, setSessionExpanded] = useState(false);
  const activeMood = checkIns.data?.find(action => action.id === selectedMood) ?? checkIns.data?.[0];
  const actions = useFocusedActionData(listActionReminderTargets);
  const [expandedAction, setExpandedAction] = useState<string>();
  const [preferences, setPreferences] = useState<ReminderPreferences>();
  const [pending, setPending] = useState<ReminderCategory>();
  const [error, setError] = useState('');
  const [failedUpdate, setFailedUpdate] = useState<{ category: ReminderCategory; value: boolean }>();
  const [retry, setRetry] = useState(0);
  const saving = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void getReminderPreferences(controller.signal).then(value => {
      if (!controller.signal.aborted) setPreferences(value);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load reminder settings.');
    });
    return () => controller.abort();
  }, [retry]);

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

  return <Page title="Reminders" back={{ label: 'Back to Me', onPress: () => router.dismissTo('/me'),
    icon: <SymbolView name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }}
      size={18} tintColor={theme.colors.accent} fallback={<Text style={typography.body}>←</Text>} /> }}>
    <IosPushSettings />
    {failedUpdate ? <Button label="Retry" variant="tertiary"
      accessibilityLabel={`Retry ${labels[failedUpdate.category]} reminder setting`}
      onPress={() => void update(failedUpdate.category, failedUpdate.value)} /> : null}
    {error ? <Button label="Retry" onPress={() => { setError(''); setRetry(version => version + 1); }} /> : null}
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: moodExpanded }}
        onPress={() => setMoodExpanded(value => !value)} style={styles.row}>
        <Text style={[typography.heading, styles.label]}>Record mood</Text>
        <ExpandChevron expanded={moodExpanded} />
      </Pressable>
      {moodExpanded && (preferences?.check_ins === false ?
        <Button label="Resume check-in reminders" variant="secondary" disabled={pending !== undefined}
          onPress={() => void update('check_ins', true)} /> :
        checkIns.error ? <Button label="Retry check-in schedules" variant="tertiary" onPress={checkIns.retry} /> :
        checkIns.loading ? <ActivityIndicator accessibilityLabel="Loading check-in schedules" /> :
        activeMood ? <>
          {checkIns.data && checkIns.data.length > 1 ? checkIns.data.map(action => {
            const label = action.settings.start_date ?? action.created_at.slice(0, 10);
            return <Pressable key={action.id} accessibilityRole="button"
              accessibilityState={{ selected: action.id === activeMood.id }} style={styles.todo}
              onPress={() => setSelectedMood(action.id)}>
              <Text style={typography.body}>Record mood · {label}</Text>
            </Pressable>;
          }) : null}
          <MoodScheduleScreen actionId={activeMood.id} embedded />
        </> : <Text style={typography.caption}>No active Record mood schedule.</Text>)}
    </Card>
    <Card>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: sessionExpanded }}
        onPress={() => setSessionExpanded(value => !value)} style={styles.row}>
        <Text style={[typography.heading, styles.label]}>Sessions</Text>
        <ExpandChevron expanded={sessionExpanded} />
      </Pressable>
      {sessionExpanded && (preferences?.sessions === false ?
        <Button label="Resume session reminders" variant="secondary" disabled={pending !== undefined}
          onPress={() => void update('sessions', true)} /> : <SessionReminderEditor />)}
    </Card>
    <Card>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={[typography.heading, styles.label]}>Action reminders</Text>
        {preferences ? <Switch accessibilityLabel="Action reminders" value={preferences.actions}
          disabled={pending !== undefined} onValueChange={value => void update('actions', value)} /> : null}
      </View>
      {actions.error ? <>
        <Text accessibilityRole="alert" style={typography.error}>Could not load your actions.</Text>
        <Button label="Retry actions" variant="tertiary" onPress={actions.retry} />
      </> : actions.loading ? <ActivityIndicator accessibilityLabel="Loading actions" color={theme.colors.accent} /> :
        actions.data?.length ? actions.data.map(action => {
          const expanded = expandedAction === action.id;
          const title = action.type === 'todo' ? todoTitle(action.title, action.settings.exact_task) :
            action.type === 'practise_relaxation_breathing' ? practiceTitle(action.settings) :
              action.settings.agreed_activity || 'Do an enjoyable or meaningful activity';
          return <View key={action.id}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
              accessibilityLabel={`Reminder for ${title}`}
              onPress={() => setExpandedAction(current => current === action.id ? undefined : action.id)}
              style={styles.todo}>
              <Text style={[typography.body, styles.label]}>{title}</Text>
              <ExpandChevron expanded={expanded} />
            </Pressable>
            {expanded && (action.type === 'todo' ? <TodoReminderEditor id={action.id} dueDate={action.settings.due_date}
              categoryEnabled={preferences?.actions} /> : <RecurringReminderEditor action={action}
              categoryEnabled={preferences?.actions} />)}
          </View>;
        }) : <Text style={typography.caption}>Confirmed, active actions will appear here.</Text>}
    </Card>
  </Page>;
}

const styles = StyleSheet.create({
  row: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact },
  label: { flex: 1 },
  todo: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center',
    gap: theme.spacing.compact, borderTopWidth: 1, borderTopColor: theme.colors.line },
});
