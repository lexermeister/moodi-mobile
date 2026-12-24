import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Pressable, Switch, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { getSessionReminderSettings, saveSessionReminderSettings, storeSessionAppointment } from '../actions/actionsApi';
import { isUpcomingSessionSchedule } from '../journey/upcomingSessionDateTime';
import { loadUpcomingSession } from '../journey/upcomingSessionStorage';

type Settings = Awaited<ReturnType<typeof getSessionReminderSettings>>;
const leadTimes = [{ hours: 1, label: '1 hour' }, { hours: 24, label: '1 day' }, { hours: 48, label: '2 days' }] as const;

export function SessionReminderEditor() {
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
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(() => () => setReload(version => version + 1));
    });
    return () => controller.abort();
  }, [reload]));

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
      setSettings(await saveSessionReminderSettings(enabled, hours));
    } catch {
      setFailed(() => () => void update(enabled, hours));
    } finally {
      setBusy(false);
    }
  }

  return <View style={{ gap: theme.spacing.small }}>
    {settings ? <>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={typography.body}>Pre-session summary reminder</Text>
        <Switch accessibilityLabel="Pre-session summary reminder" value={settings.enabled} disabled={busy}
          onValueChange={value => void update(value, settings.lead_hours)} />
      </View>
      <View style={{ gap: theme.spacing.small }}>
        <Text style={typography.caption}>Remind me before the session</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small }}>
          {leadTimes.map(({ hours, label }) => <Pressable key={hours} accessibilityRole="button"
            accessibilityState={{ selected: settings.lead_hours === hours, disabled: busy }} disabled={busy}
            onPress={() => void update(settings.enabled, hours)}
            style={{ minHeight: theme.control.target, paddingHorizontal: theme.spacing.compact,
              justifyContent: 'center', borderRadius: theme.radius.button,
              backgroundColor: settings.lead_hours === hours ? theme.colors.lavender : theme.colors.soft }}>
            <Text style={typography.body}>{label}</Text>
          </Pressable>)}
        </View>
      </View>
    </> : null}
    {failed ? <Button label="Retry" variant="tertiary" onPress={failed} /> : null}
  </View>;
}
