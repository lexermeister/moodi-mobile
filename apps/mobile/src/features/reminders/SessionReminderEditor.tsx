import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { getSessionReminderSettings, saveSessionReminderSettings, storeSessionAppointment } from '../actions/actionsApi';
import { isUpcomingSessionSchedule } from '../journey/upcomingSessionDateTime';
import { loadUpcomingSession } from '../journey/upcomingSessionStorage';
import { ReminderToggle, reminderStyles } from './ReminderControls';

type Settings = Awaited<ReturnType<typeof getSessionReminderSettings>>;
const leadTimes = [{ hours: 1, label: '1 hour' }, { hours: 24, label: '1 day' }, { hours: 48, label: '2 days' }] as const;

export function SessionReminderEditor({ onSummaryChange }: { onSummaryChange: (summary: string) => void }) {
  const [settings, setSettings] = useState<Settings>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<() => void>();
  const [reload, setReload] = useState(0);
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    if (reload) setFailed(undefined);
    void getSessionReminderSettings(controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setSettings(value);
      onSummaryChange(summary(value));
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(() => () => setReload(version => version + 1));
    });
    return () => controller.abort();
  }, [onSummaryChange, reload]));

  async function update(enabled: boolean, hours: Settings['lead_hours']) {
    if (busy || !settings) return;
    setBusy(true);
    setFailed(undefined);
    try {
      if (enabled && !settings.appointment) {
        const appointment = await loadUpcomingSession();
        if (isUpcomingSessionSchedule(appointment) && !await storeSessionAppointment(appointment)) {
          throw new Error("Could not sync the upcoming session.");
        }
      }
      const saved = await saveSessionReminderSettings(enabled, hours);
      setSettings(saved);
      onSummaryChange(summary(saved));
    } catch {
      setFailed(() => () => void update(enabled, hours));
    } finally {
      setBusy(false);
    }
  }

  return <View style={reminderStyles.editor}>
    {settings ? <>
      <ReminderToggle label="Pre-session summary reminder" value={settings.enabled} disabled={busy}
        onValueChange={value => void update(value, settings.lead_hours)} />
      <Text style={typography.caption}>Remind me before the session</Text>
      <View style={styles.choices}>
        {leadTimes.map(({ hours, label }) => <Pressable key={hours} accessibilityRole="button"
          accessibilityState={{ selected: settings.lead_hours === hours, disabled: busy }} disabled={busy}
          onPress={() => void update(settings.enabled, hours)}
          style={[styles.choice, settings.lead_hours === hours && styles.selected]}>
          <Text style={reminderStyles.controlLabel}>{label}</Text>
        </Pressable>)}
      </View>
    </> : !failed ? <ActivityIndicator accessibilityLabel="Loading session reminder" color={theme.colors.accent} /> : null}
    {failed ? <>
      <Text accessibilityRole="alert" style={typography.error}>Couldn’t update the session reminder.</Text>
      <Button label="Retry" variant="tertiary" onPress={failed} />
    </> : null}
  </View>;
}

function summary(settings: Settings) {
  if (!settings.enabled) return 'Reminder off';
  if (!settings.appointment) return 'No upcoming session';
  return `${leadTimes.find(option => option.hours === settings.lead_hours)?.label} before your session`;
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  choice: { minHeight: theme.control.target, flexGrow: 1, paddingHorizontal: theme.spacing.small,
    alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.small,
    borderWidth: 1, borderColor: theme.colors.line, backgroundColor: theme.colors.surface },
  selected: { backgroundColor: theme.colors.selected, borderColor: theme.colors.lavender },
});
