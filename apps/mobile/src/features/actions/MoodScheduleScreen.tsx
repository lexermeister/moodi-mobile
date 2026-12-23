import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Card, Page, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { getActionResetVersion, subscribeToActionReset } from './actionReadCache';
import { getMoodSchedule, updateMoodSchedule } from './actionsApi';
import type { MoodSchedulePreview } from './actionTypes';
import { MoodScheduleFields } from './MoodScheduleFields';
import { moodScheduleFields, scheduleFromSettings, validMoodSchedule, type MoodSchedule } from './moodSetup';
import { formatNextReminder } from './scheduleFormatting';
import { isMoodActionEditable } from './moodSchedule';

export function MoodScheduleScreen({ actionId }: { actionId: string }) {
  const identity = useSyncExternalStore(subscribeToActionReset, getActionResetVersion, getActionResetVersion);
  return <ScheduleEditor key={`${actionId}:${identity}`} actionId={actionId} identity={identity} />;
}

function ScheduleEditor({ actionId, identity }: { actionId: string; identity: number }) {
  const router = useRouter();
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [preview, setPreview] = useState<MoodSchedulePreview>();
  const [schedule, setSchedule] = useState<MoodSchedule>();
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const mounted = useRef(true);
  const [message, setMessage] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  useEffect(() => {
    const controller = new AbortController();
    void getMoodSchedule(actionId, controller.signal).then(result => {
      if (controller.signal.aborted || identity !== getActionResetVersion()) return;
      setPreview(result);
      setSchedule(scheduleFromSettings(result.action.settings, deviceZone));
      setEnabled(Boolean(result.action.reminders_enabled));
      setMessage(null);
      setSaved(false);
      setLoading(false);
    }, error => {
      if (controller.signal.aborted) return;
      setMessage(error instanceof Error ? error.message : 'Could not load schedule.');
      setLoading(false);
    });
    return () => controller.abort();
  }, [actionId, deviceZone, identity, retry]);

  function back() { if (saving.current) return; if (router.canGoBack()) router.back(); else router.replace('/moodi'); }
  function reload() { setLoading(true); setRetry(value => value + 1); }
  async function save() {
    if (!preview || !schedule || saving.current || !validMoodSchedule(schedule)) return;
    saving.current = true; setBusy(true); setMessage(null);
    try {
      const result = await updateMoodSchedule(actionId, { ...moodScheduleFields(schedule), reminders_enabled: enabled,
        expected_revision: preview.action.revision });
      if (!mounted.current || identity !== getActionResetVersion()) return;
      setPreview(result); setSchedule(scheduleFromSettings(result.action.settings, deviceZone));
      setEnabled(Boolean(result.action.reminders_enabled)); setSaved(true);
    } catch (error) {
      if (mounted.current && identity === getActionResetVersion()) setMessage(error instanceof Error ? error.message : 'Could not save schedule.');
    } finally { saving.current = false; if (mounted.current) setBusy(false); }
  }

  const editable = preview ? isMoodActionEditable(preview.action) : false;
  const supported = preview?.action.settings.configuration.input_kind === 'numeric_0_10';
  const canEnable = Boolean(preview?.reminder_service_available && supported && editable);
  const disabled = busy || loading || !editable;
  return <Page title="Record mood" back={{ label: '‹ Back', onPress: back }}>
    <Text style={typography.heading}>Check-in schedule</Text>
    {loading ? <ActivityIndicator accessibilityLabel="Loading schedule" /> : null}
    {preview && schedule ? <Card>
      <Text style={typography.body}>Next reminder · {formatNextReminder(preview)}</Text>
      {!editable ? <Text style={typography.body}>This action is no longer active.</Text> : null}
      <MoodScheduleFields schedule={schedule} deviceZone={deviceZone} disabled={disabled}
        onChange={value => { setSchedule(value); setSaved(false); }} />
      <View style={styles.row}>
        <Text style={styles.label}>Reminders</Text>
        <Switch accessibilityLabel="Reminders" value={enabled} disabled={disabled || (!canEnable && !enabled)}
          onValueChange={value => { setEnabled(value); setSaved(false); }} />
      </View>
      {!canEnable ? <Text style={typography.body}>{supported ? 'Reminders are currently unavailable.' : 'Reminders are unavailable for this mood scale.'}</Text> : null}
      {message && <Text accessibilityRole="alert" style={typography.error}>{message}</Text>}
      {saved && <Text accessibilityLiveRegion="polite" style={typography.body}>Schedule saved.</Text>}
      <Button label={busy ? 'Saving…' : 'Save schedule'} disabled={disabled || !validMoodSchedule(schedule)} onPress={() => void save()} />
    </Card> : message ? <Text accessibilityRole="alert" style={typography.error}>{message}</Text> : null}
    {message ? <Button label="Reload saved schedule" secondary onPress={reload} disabled={busy || loading} /> : null}
    <Button label={saved ? 'Done' : 'Cancel'} secondary disabled={busy} onPress={back} />
  </Page>;
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { ...theme.type.label, color: theme.colors.ink } });
