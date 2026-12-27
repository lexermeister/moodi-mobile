import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { useFocusEffect } from 'expo-router';
import { getActionResetVersion } from './actionReadCache';
import { getActionSchedule, saveActionSchedule } from './actionsApi';
import { ActionScheduleCard } from './ActionScheduleCard';
import {
  frequencyLabels, savedSchedule, schedulePayload, scheduleReady, scheduleSummary,
  type ActionSchedule, type ActionScheduleSettings,
} from './actionSchedule';
import { foreignScheduleZoneLabel, formatClockTime } from './scheduleFormatting';
import { WEEKDAYS } from './moodSetup';

export function SavedActionSchedule({ id, visible = true, categoryEnabled, onSummaryChange }: {
  id: string; visible?: boolean; categoryEnabled?: boolean; onSummaryChange?: (summary: string, settings: ActionScheduleSettings) => void;
}) {
  const [settings, setSettings] = useState<ActionScheduleSettings>();
  const [draft, setDraft] = useState<ActionSchedule>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [retry, setRetry] = useState(0);
  const saving = useRef(false);
  const focused = useRef(false);
  const summaryChange = useRef(onSummaryChange);

  useEffect(() => { summaryChange.current = onSummaryChange; }, [onSummaryChange]);

  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    focused.current = true;
    if (retry) setError('');
    void getActionSchedule(id, controller.signal).then(result => {
      if (controller.signal.aborted) return;
      const schedule = savedSchedule(result);
      setSettings(result);
      setDraft(schedule);
      setError('');
      summaryChange.current?.(scheduleSummary(schedule), result);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load the schedule.');
    });
    return () => { focused.current = false; controller.abort(); };
  }, [id, retry]));

  async function save() {
    if (saving.current || !settings || !draft) return;
    const identity = getActionResetVersion();
    saving.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await saveActionSchedule(id, schedulePayload(draft), settings.revision);
      if (identity !== getActionResetVersion() || !focused.current) return;
      const next = savedSchedule(result);
      setSettings(result);
      setDraft(next);
      setSaved(true);
      summaryChange.current?.(scheduleSummary(next), result);
    } catch (cause) {
      if (identity === getActionResetVersion() && focused.current) {
        setError(cause instanceof Error ? cause.message : 'Could not save the schedule.');
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  if (!visible) return null;
  if (!settings || !draft) return error
    ? <Button label="Retry loading schedule" secondary onPress={() => setRetry(value => value + 1)} />
    : <ActivityIndicator accessibilityLabel="Loading schedule" color={theme.colors.accent} />;
  const dirty = JSON.stringify(schedulePayload(draft)) !== JSON.stringify(schedulePayload(savedSchedule(settings)));
  const timeRequired = settings.action.time_required ?? false;
  const legacy = settings.legacy_alert;
  const legacyDetail = legacy?.state === 'enabled' ? [
    legacy.cadence === 'weekly' ? WEEKDAYS[legacy.weekly_weekday ?? 0] : frequencyLabels[legacy.cadence],
    formatClockTime(legacy.time), foreignScheduleZoneLabel(legacy.time_zone),
  ].filter(Boolean).join(' · ') : undefined;

  return <ActionScheduleCard value={draft} kind={settings.action.type} dateLabel={draft.repeat ? 'Start date' : 'Date'} timeRequired={timeRequired}
    disabled={busy || !settings.editable} alertsAvailable={settings.available && settings.confirmed}
    legacyDetail={legacyDetail}
    onChange={value => { setDraft(value); setError(''); setSaved(false); }}
    footer={<>
      {!settings.confirmed ? <Text style={typography.caption}>Confirm this session’s actions to enable reminders.</Text> :
        !(categoryEnabled ?? settings.category_enabled) ? <Text style={typography.caption}>Reminders are paused in Settings.</Text> : null}
      {!settings.editable ? <Text style={typography.caption}>This action is no longer active.</Text> : null}
      {error ? <View>
        <Text accessibilityRole="alert" style={typography.error}>{error}</Text>
        <Button label="Reload saved schedule" variant="tertiary" onPress={() => setRetry(value => value + 1)} />
      </View> : null}
      {saved ? <Text accessibilityLiveRegion="polite" style={typography.caption}>Schedule saved.</Text> : null}
      {settings.editable ? <Button label={busy ? 'Saving…' : 'Save schedule'}
        disabled={busy || !dirty || !scheduleReady(draft, settings.action.type, timeRequired)}
        onPress={() => void save()} /> : null}
    </>}
  />;
}
