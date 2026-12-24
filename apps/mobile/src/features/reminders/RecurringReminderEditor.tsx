import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { ActionsApiError, getRecurringReminder, saveRecurringReminder } from '../actions/actionsApi';
import type { ActivityAction } from '../actions/activityTypes';
import { MoodScheduleFields } from '../actions/MoodScheduleFields';
import { suggestedCadence, validMoodSchedule, type MoodSchedule } from '../actions/moodSetup';
import type { PracticeAction } from '../actions/practiceTypes';
import type { RecurringReminderSettings } from './reminderTypes';

function scheduleFrom(result: RecurringReminderSettings, action: ActivityAction | PracticeAction, zone: string): MoodSchedule {
  const saved = result.reminder;
  return {
    cadence: saved?.cadence ?? suggestedCadence(action.settings.frequency),
    weeklyWeekday: saved?.weekly_weekday ?? null,
    time: saved?.time ?? action.settings.reminder_time ?? '',
    timeZone: saved?.time_zone ?? action.settings.reminder_time_zone ?? zone,
  };
}

export function RecurringReminderEditor({ action, categoryEnabled }: {
  action: ActivityAction | PracticeAction; categoryEnabled?: boolean;
}) {
  const [settings, setSettings] = useState<RecurringReminderSettings>();
  const [schedule, setSchedule] = useState<MoodSchedule>();
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const saving = useRef(false);
  const [edited, setEdited] = useState(false);
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

  useEffect(() => {
    const controller = new AbortController();
    void getRecurringReminder(action.id, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setSettings(result);
      setSchedule(scheduleFrom(result, action, deviceZone));
      setEnabled(!result.reminder || result.reminder.state === 'enabled');
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load the reminder.');
    });
    return () => controller.abort();
  }, [action, deviceZone, retry]);

  const save = useCallback(async () => {
    if (!settings || !schedule || saving.current || (!settings.available && enabled)) return;
    const normalized = { ...schedule, timeZone: schedule.timeZone.trim() };
    if (!validMoodSchedule(normalized)) {
      return;
    }
    try {
      new Intl.DateTimeFormat(undefined, { timeZone: normalized.timeZone });
    } catch {
      setError('Enter a timezone such as Europe/Belgrade.');
      return;
    }
    setEdited(false);
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await saveRecurringReminder(action.id, {
        cadence: normalized.cadence,
        weekly_weekday: normalized.weeklyWeekday,
        time: normalized.time,
        time_zone: normalized.timeZone,
        state: enabled ? 'enabled' : 'disabled',
      }, settings.revision);
      setSettings(result);
      setSchedule(scheduleFrom(result, action, deviceZone));
    } catch (cause) {
      setError(cause instanceof ActionsApiError ? cause.message : 'Could not save the reminder.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }, [action, deviceZone, enabled, schedule, settings]);

  useEffect(() => {
    if (!edited || !schedule || !validMoodSchedule(schedule)) return;
    const timer = setTimeout(() => void save(), 250);
    return () => clearTimeout(timer);
  }, [edited, save, schedule]);

  function markEdited() {
    setError('');
    setEdited(true);
  }

  return <View style={styles.editor}>
    {error && settings && !edited ? <Button label="Retry" variant="tertiary" onPress={() => void save()} /> : null}
    {settings && schedule ? <>
      {!(categoryEnabled ?? settings.category_enabled) ?
        <Text style={typography.caption}>The Actions category is off.</Text> : null}
      {!settings.available ? <Text style={typography.caption}>Reminders are currently unavailable for this action.</Text> : null}
      {settings.reminder ? <View style={styles.toggle}>
        <Text style={typography.body}>Reminder on</Text>
        <Switch accessibilityLabel="Recurring reminder on" value={enabled}
          disabled={busy || (!settings.available && !enabled)} onValueChange={value => { setEnabled(value); markEdited(); }} />
      </View> : null}
      <MoodScheduleFields schedule={schedule} onChange={value => { setSchedule(value); markEdited(); }} deviceZone={deviceZone}
        timeLabel="Reminder time" editableZone disabled={busy || !settings.available} />
    </> : error ? <Button label="Retry" variant="secondary" onPress={() => {
      setError(''); setRetry(version => version + 1);
    }} /> : <ActivityIndicator accessibilityLabel="Loading reminder" color={theme.colors.accent} />}
  </View>;
}

const styles = StyleSheet.create({
  editor: { backgroundColor: theme.colors.soft, borderRadius: theme.radius.card,
    padding: theme.spacing.compact, marginBottom: theme.spacing.compact, gap: theme.spacing.small },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.small },
});
