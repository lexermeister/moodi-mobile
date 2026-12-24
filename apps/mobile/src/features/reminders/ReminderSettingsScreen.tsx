import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Card, Page, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { getReminderPreferences, listActionReminderTargets, setReminderPreference } from '../actions/actionsApi';
import { todoTitle } from '../actions/todoTypes';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { practiceTitle } from '../actions/practiceFlowDomain';
import { RecurringReminderEditor } from './RecurringReminderEditor';
import { SessionReminderEditor } from './SessionReminderEditor';
import { TodoReminderEditor } from './TodoReminderEditor';
import { reminderCategories, type ReminderCategory, type ReminderPreferences } from './reminderTypes';

const labels: Record<ReminderCategory, string> = { sessions: 'Sessions', check_ins: 'Check-ins', actions: 'Actions' };

export function ReminderSettingsScreen() {
  const router = useRouter();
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

  return <Page title="Reminders" back={{ label: 'Me', onPress: () => router.navigate('/me') }}>
    {failedUpdate ? <Button label="Retry" variant="tertiary"
      accessibilityLabel={`Retry ${labels[failedUpdate.category]} reminder setting`}
      onPress={() => void update(failedUpdate.category, failedUpdate.value)} /> : null}
    {preferences ? <Card>{reminderCategories.map(category => <View key={category} style={styles.row}>
      <View style={styles.label}>
        <Text style={typography.heading}>{labels[category]}</Text>
      </View>
      <Switch accessibilityLabel={`${labels[category]} reminders`} value={preferences[category]}
        disabled={pending !== undefined} onValueChange={value => void update(category, value)} />
    </View>)}</Card> : error ?
      <Button label="Retry" onPress={() => { setError(''); setRetry(version => version + 1); }} /> :
      <ActivityIndicator accessibilityLabel="Loading reminder settings" color={theme.colors.accent} />}
    <Card><SessionReminderEditor /></Card>
    <Card>
      <Text accessibilityRole="header" style={typography.heading}>Action reminders</Text>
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
              <Text aria-hidden style={typography.caption}>{expanded ? '−' : '+'}</Text>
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
