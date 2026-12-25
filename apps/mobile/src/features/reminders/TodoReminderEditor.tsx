import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { ActionsApiError, getTodoReminder, saveTodoReminder } from '../actions/actionsApi';
import { isCalendarDate } from '../journey/upcomingSessionDateTime';
import { reminderDeviceZone, validReminderZone } from './actionReminderRules';
import { TodoReminderFields } from './TodoReminderFields';
import type { TodoReminderRule, TodoReminderSettings } from './reminderTypes';

function initialRule(result: TodoReminderSettings, dueDate: string | null): TodoReminderRule {
  const reminder = result.reminder;
  return reminder ? {
    date: reminder.date, time: reminder.time, time_zone: reminder.time_zone, state: reminder.state,
  } : {
    date: dueDate ?? '', time: '', time_zone: reminderDeviceZone(),
    state: 'enabled',
  };
}

export function TodoReminderEditor({ id, dueDate, categoryEnabled, onSaved }: {
  id: string; dueDate: string | null; categoryEnabled?: boolean; onSaved?: (revision: number) => void;
}) {
  const [settings, setSettings] = useState<TodoReminderSettings>();
  const [rule, setRule] = useState<TodoReminderRule>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const saving = useRef(false);
  const [edited, setEdited] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void getTodoReminder(id, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setSettings(result);
      setRule(initialRule(result, dueDate));
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load the reminder.');
    });
    return () => controller.abort();
  }, [dueDate, id, reload]);

  const save = useCallback(async () => {
    if (!settings?.confirmed || !rule || saving.current || (!settings.available && !settings.reminder)) return;
    const updated = { ...rule, time_zone: rule.time_zone.trim() };
    if (!isCalendarDate(updated.date) || !updated.time) {
      return;
    }
    setEdited(false);
    if (!validReminderZone(updated.time_zone)) {
      setError('Enter a timezone such as Europe/Belgrade.');
      return;
    }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await saveTodoReminder(id, updated, settings.revision);
      setSettings(result);
      setRule(initialRule(result, dueDate));
      onSaved?.(result.revision);
    } catch (cause) {
      setError(cause instanceof ActionsApiError ? cause.message : 'Could not save the reminder.');
      if (cause instanceof ActionsApiError && cause.status === 409) {
        try { setSettings(await getTodoReminder(id)); } catch { /* Keep the user's draft. */ }
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }, [dueDate, id, onSaved, rule, settings]);

  useEffect(() => {
    if (!edited || !rule || !isCalendarDate(rule.date) || !rule.time) return;
    const timer = setTimeout(() => void save(), 250);
    return () => clearTimeout(timer);
  }, [edited, rule, save]);

  function edit(changes: Partial<TodoReminderRule>) {
    setRule(current => current ? { ...current, ...changes } : current);
    setError('');
    setEdited(true);
  }

  const saved = settings?.reminder;
  return <View style={styles.editor}>
    {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
    {error && settings && !edited ? <Button label="Retry" variant="tertiary" onPress={() => void save()} /> : null}
    {!settings || !rule ? error ?
      <Button label="Retry" variant="secondary" onPress={() => { setError(''); setReload(value => value + 1); }} /> :
      <ActivityIndicator accessibilityLabel="Loading reminder" color={theme.colors.accent} /> :
      <>
        {!settings.confirmed ? <Text style={typography.caption}>Confirm the session’s actions to manage this reminder.</Text> : null}
        {!(categoryEnabled ?? settings.category_enabled) ? <Text style={typography.caption}>The Actions category is off.</Text> : null}
        {saved ? <View style={styles.toggle}>
          <Text style={typography.body}>Reminder on</Text>
          <Switch accessibilityLabel="To-do reminder on" value={rule.state === 'enabled'}
            disabled={busy || !settings.confirmed}
            onValueChange={enabled => edit({ state: enabled ? 'enabled' : 'disabled' })} />
        </View> : null}
        {!settings.available ? <Text style={typography.caption}>Reminder delivery is currently unavailable.</Text> : null}
        {(saved || settings.confirmed) ? <TodoReminderFields rule={rule}
          disabled={busy || !settings.confirmed || (!settings.available && !saved)} onChange={edit} /> : null}
      </>}
  </View>;
}

const styles = StyleSheet.create({
  editor: { backgroundColor: theme.colors.soft, borderRadius: theme.radius.card,
    padding: theme.spacing.compact, marginBottom: theme.spacing.compact, gap: theme.spacing.small },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.small },
});
