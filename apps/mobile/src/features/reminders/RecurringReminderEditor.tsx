import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { ActionsApiError, getRecurringReminder, saveRecurringReminder } from '../actions/actionsApi';
import type { ActivityAction } from '../actions/activityTypes';
import { MoodScheduleFields } from '../actions/MoodScheduleFields';
import { suggestedCadence, validMoodSchedule, type MoodSchedule } from '../actions/moodSetup';
import type { PracticeAction } from '../actions/practiceTypes';
import { recurringRule, reminderDeviceZone, scheduleFromRule, validReminderZone } from './actionReminderRules';
import type { RecurringReminderSettings } from './reminderTypes';
import { ReminderToggle, reminderStyles } from './ReminderControls';
import { reminderScheduleLabel } from './reminderPresentation';

function scheduleFrom(result: RecurringReminderSettings, action: ActivityAction | PracticeAction, zone: string): MoodSchedule {
  const saved = result.reminder;
  return saved ? scheduleFromRule(saved) : {
    cadence: suggestedCadence(action.settings.frequency),
    weeklyWeekday: null,
    time: action.settings.reminder_time ?? '',
    timeZone: action.settings.reminder_time_zone ?? zone,
  };
}

export function RecurringReminderEditor({ action, categoryEnabled, visible = true, onSummaryChange }: {
  action: ActivityAction | PracticeAction; categoryEnabled?: boolean; visible?: boolean; onSummaryChange?: (summary: string) => void;
}) {
  const [settings, setSettings] = useState<RecurringReminderSettings>();
  const [schedule, setSchedule] = useState<MoodSchedule>();
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const saving = useRef(false);
  const [edited, setEdited] = useState(false);
  const deviceZone = reminderDeviceZone();
  const canEdit = settings?.available || (settings?.confirmed === true && settings.reminder !== null && action.state === 'active');

  useEffect(() => {
    const controller = new AbortController();
    void getRecurringReminder(action.id, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      setSettings(result);
      onSummaryChange?.(reminderScheduleLabel(result.reminder));
      setSchedule(scheduleFrom(result, action, deviceZone));
      setEnabled(!result.reminder || result.reminder.state === 'enabled');
    }).catch(() => {
      if (!controller.signal.aborted) setError('Could not load the reminder.');
    });
    return () => controller.abort();
  }, [action, deviceZone, onSummaryChange, retry]);

  const save = useCallback(async () => {
    if (!settings || !schedule || !canEdit || saving.current) return;
    if (!validMoodSchedule(schedule)) return;
    const rule = recurringRule(schedule, enabled ? 'enabled' : 'disabled');
    setEdited(false);
    if (!validReminderZone(rule.time_zone)) {
      setError('Enter a timezone such as Europe/Belgrade.');
      return;
    }
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await saveRecurringReminder(action.id, rule, settings.revision);
      setSettings(result);
      onSummaryChange?.(reminderScheduleLabel(result.reminder));
      setSchedule(scheduleFrom(result, action, deviceZone));
    } catch (cause) {
      setError(cause instanceof ActionsApiError ? cause.message : 'Could not save the reminder.');
      if (cause instanceof ActionsApiError && cause.status === 409) {
        try { setSettings(await getRecurringReminder(action.id)); } catch { /* Keep the user's draft. */ }
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }, [action, canEdit, deviceZone, enabled, onSummaryChange, schedule, settings]);

  useEffect(() => {
    if (!edited || !schedule || !validMoodSchedule(schedule)) return;
    const timer = setTimeout(() => void save(), 250);
    return () => clearTimeout(timer);
  }, [edited, save, schedule]);

  function markEdited() {
    setError('');
    setEdited(true);
  }

  if (!visible) return null;

  return <View style={reminderStyles.editor}>
    {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
    {error && settings && !edited ? <Button label="Retry" variant="tertiary" onPress={() => void save()} /> : null}
    {settings && schedule ? <>
      {!(categoryEnabled ?? settings.category_enabled) ?
        <Text style={typography.caption}>Action reminders are paused in Settings.</Text> : null}
      {settings.confirmed === false ? <Text style={typography.caption}>Confirm the session’s actions to manage this reminder.</Text> :
        !settings.available ? <Text style={typography.caption}>Reminder delivery is currently unavailable.</Text> : null}
      {settings.reminder ? <ReminderToggle label="Reminder on" accessibilityLabel="Recurring reminder on" value={enabled}
        disabled={busy || !canEdit} onValueChange={value => { setEnabled(value); markEdited(); }} /> : null}
      {settings.reminder || settings.confirmed !== false ? <MoodScheduleFields compact schedule={schedule}
        onChange={value => { setSchedule(value); markEdited(); }} deviceZone={deviceZone}
        timeLabel="Reminder time" frequencyLabel="Reminder frequency" editableZone disabled={busy || !canEdit} /> : null}
    </> : error ? <Button label="Retry" variant="secondary" onPress={() => {
      setError(''); setRetry(version => version + 1);
    }} /> : <ActivityIndicator accessibilityLabel="Loading reminder" color={theme.colors.accent} />}
  </View>;
}
