import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Linking, StyleSheet, Switch, Text, View } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { getPushDevice, unregisterPushDevice } from '../actions/actionsApi';
import { loadNativePush, pushAvailableInBuild, pushUnavailableReason } from './pushEnvironment.ios';

export function IosPushSettings() {
  const [available, setAvailable] = useState(false);
  const [availabilityDetail, setAvailabilityDetail] = useState("Checking local backend…");
  const [enabled, setEnabled] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<boolean>();
  const changing = useRef(false);
  const supported = pushAvailableInBuild();

  useFocusEffect(useCallback(() => {
    if (!supported) return;
    let active = true;
    async function load() {
      try {
        const push = await loadNativePush();
        if (!active || !push) return;
        const { installation, notificationsAllowed, getPushPermissions } = push;
        const [settings, permission] = await Promise.all([
          getPushDevice(installation()), getPushPermissions(),
        ]);
        if (!active || changing.current) return;
        setAvailable(settings.available);
        setAvailabilityDetail(settings.available ? "" : "Backend reports push disabled.");
        setEnabled(settings.registered && notificationsAllowed(permission));
        setBlocked(!notificationsAllowed(permission) && !permission.canAskAgain);
      } catch { if (active) setAvailabilityDetail("Could not load push settings or native permissions."); }
    }
    void load();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void load();
    });
    return () => { active = false; subscription.remove(); };
  }, [supported]));

  async function update(value: boolean) {
    if (changing.current) return;
    changing.current = true;
    setBusy(true);
    setRetry(undefined);
    try {
      const push = await loadNativePush();
      if (!push) return;
      const { installation, getPushPermissions, notificationsAllowed, requestPushPermissions, enablePush } = push;
      const id = installation();
      if (value) {
        const current = await getPushPermissions();
        const permission = notificationsAllowed(current) || !current.canAskAgain
          ? current : await requestPushPermissions();
        setBlocked(!notificationsAllowed(permission) && !permission.canAskAgain);
        setEnabled(await enablePush(id, permission));
      } else {
        await unregisterPushDevice(id);
        setEnabled(false);
      }
    } catch {
      setRetry(value);
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  if (!supported || !available) {
    return __DEV__ ? <Card>
      <Text style={typography.body}>iPhone push notifications unavailable: {pushUnavailableReason() ?? availabilityDetail}</Text>
    </Card> : null;
  }
  return <Card>
    <View style={styles.row}>
      <Text style={[typography.body, styles.label]}>iPhone push notifications</Text>
      <Switch accessibilityLabel="iPhone push notifications" disabled={busy}
        value={enabled} onValueChange={value => void update(value)} />
    </View>
    {blocked ? <Button label="Open iOS Settings" variant="tertiary" onPress={() => void Linking.openSettings()} /> : null}
    {retry !== undefined ? <Button label="Retry push settings" variant="tertiary" onPress={() => void update(retry)} /> : null}
  </Card>;
}

const styles = StyleSheet.create({
  row: { minHeight: theme.control.target, alignItems: 'center', flexDirection: 'row', gap: theme.spacing.compact },
  label: { flex: 1 },
});
