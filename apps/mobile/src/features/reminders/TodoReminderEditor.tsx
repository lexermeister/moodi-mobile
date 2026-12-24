import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { ActionsApiError, getTodoReminder, saveTodoReminder } from '../actions/actionsApi';
import { MoodTimeField } from '../actions/MoodTimeField';
import { SessionDateTimeFields } from '../journey/SessionDateTimeFields';
import { isCalendarDate } from '../journey/upcomingSessionDateTime';
import type { TodoReminderRule, TodoReminderSettings } from './reminderTypes';

function initialRule(result: TodoReminderSettings, dueDate: string | null): TodoReminderRule {
  const reminder = result.reminder;
  return reminder ? {
    date: reminder.date, time: reminder.time, time_zone: reminder.time_zone, state: reminder.state,
  } : {
    date: dueDate ?? '', time: '', time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    state: 'enabled',
  };
}

export function TodoReminderEditor({ id, dueDate, categoryEnabled }: {
  id: string; dueDate: string | null; categoryEnabled?: boolean;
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
    if (!settings?.confirmed || !rule || saving.current || (!settings.available && rule.state === 'enabled')) return;
    const updated = {
      ...rule, date: rule.date, time_zone: rule.time_zone.trim(),
    };
    const { state } = updated;
    if (!updated.date || !isCalendarDate(updated.date) || !updated.time || !updated.time_zone) {
      return;
    }
    try {
      new Intl.DateTimeFormat(undefined, { timeZone: updated.time_zone });
    } catch {
      setError('Enter a timezone such as Europe/Belgrade.');
      return;
    }
    setEdited(false);
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await saveTodoReminder(id, {
        date: updated.date, time: updated.time, time_zone: updated.time_zone, state,
      }, settings.revision);
      setSettings(result);
      setRule(initialRule(result, dueDate));
    } catch (cause) {
      setError(cause instanceof ActionsApiError ? cause.message : 'Could not save the reminder.');
      if (cause instanceof ActionsApiError && cause.status === 409) {
        try { setSettings(await getTodoReminder(id)); } catch { /* Keep the user's draft. */ }
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }, [dueDate, id, rule, settings]);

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
    {error && settings && !edited ? <Button label="Retry" variant="tertiary" onPress={() => void save()} /> : null}
    {!settings || !rule ? error ?
      <Button label="Retry" variant="secondary" onPress={() => { setError(''); setReload(value => value + 1); }} /> :
      <ActivityIndicator accessibilityLabel="Loading reminder" color={theme.colors.accent} /> :
      !settings.confirmed ? <Text style={typography.caption}>Confirm the session’s actions to set a reminder.</Text> : <>
        {!(categoryEnabled ?? settings.category_enabled) ? <Text style={typography.caption}>The Actions category is off.</Text> : null}
        {saved ? <View style={styles.toggle}>
          <Text style={typography.body}>Reminder on</Text>
          <Switch accessibilityLabel="To-do reminder on" value={rule.state === 'enabled'}
            disabled={busy || (!settings.available && rule.state !== 'enabled')}
            onValueChange={enabled => edit({ state: enabled ? 'enabled' : 'disabled' })} />
        </View> : null}
        {!settings.available ? <Text style={typography.caption}>Reminders are currently unavailable.</Text> : null}
        <SessionDateTimeFields dateOnly dateOptional dateLabel="Reminder date"
          schedule={{ date: rule.date, time: null }} disabled={busy || !settings.available}
          onChange={({ date }) => edit({ date })} />
        <Text style={typography.caption}>Reminder time</Text>
        <MoodTimeField label="Reminder time" value={rule.time} disabled={busy || !settings.available}
          onChange={time => edit({ time })} />
        <Text style={typography.caption}>Timezone</Text>
        <TextInput accessibilityLabel="Timezone" autoCapitalize="none" autoCorrect={false}
          value={rule.time_zone} onChangeText={time_zone => edit({ time_zone })}
          style={styles.input} editable={!busy && settings.available} />
      </>}
  </View>;
}

const styles = StyleSheet.create({
  editor: { backgroundColor: theme.colors.soft, borderRadius: theme.radius.card,
    padding: theme.spacing.compact, marginBottom: theme.spacing.compact, gap: theme.spacing.small },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.small },
  input: { minHeight: theme.control.target, borderWidth: 1, borderColor: theme.colors.line,
    borderRadius: theme.radius.button, paddingHorizontal: theme.spacing.compact, color: theme.colors.ink },
});
