import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Linking, Text } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { getPushDevice, setPushDetails, unregisterPushDevice } from '../actions/actionsApi';
import { loadNativePush, pushAvailableInBuild, pushUnavailableReason } from './pushEnvironment.ios';
import { ReminderToggle } from './ReminderControls';

const detailsHint = 'Shows the name and reason, including on your locked screen.';

export function IosPushSettings() {
  const [available, setAvailable] = useState(false);
  const [availabilityDetail, setAvailabilityDetail] = useState("Checking local backend…");
  const [enabled, setEnabled] = useState(false);
  const [details, setDetails] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<() => Promise<void>>();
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
        setDetails(settings.details);
        setBlocked(!notificationsAllowed(permission) && !permission.canAskAgain);
      } catch { if (active) setAvailabilityDetail("Could not load push settings or native permissions."); }
    }
    void load();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') void load();
    });
    return () => { active = false; subscription.remove(); };
  }, [supported]));

  async function save(change: () => Promise<void>) {
    if (changing.current) return;
    changing.current = true;
    setBusy(true);
    setRetry(undefined);
    try {
      await change();
    } catch {
      setRetry(() => change);
    } finally {
      changing.current = false;
      setBusy(false);
    }
  }

  async function update(value: boolean) {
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
      setDetails(false);
    }
  }

  async function updateDetails(value: boolean) {
    const push = await loadNativePush();
    if (!push) return;
    const device = await setPushDetails(push.installation(), value);
    setEnabled(device.registered);
    setDetails(device.details);
  }

  if (!supported || !available) {
    return __DEV__ ? <Card>
      <Text style={typography.body}>iPhone push notifications unavailable: {pushUnavailableReason() ?? availabilityDetail}</Text>
    </Card> : null;
  }
  return <Card>
    <ReminderToggle label="iPhone push notifications" disabled={busy}
      value={enabled} onValueChange={value => void save(() => update(value))} />
    {enabled ? <ReminderToggle label="Show reminder details" detail={detailsHint} accessibilityHint={detailsHint}
      disabled={busy} value={details} onValueChange={value => void save(() => updateDetails(value))} /> : null}
    {blocked ? <Button label="Open iOS Settings" variant="tertiary" onPress={() => void Linking.openSettings()} /> : null}
    {retry !== undefined ? <Button label="Retry push settings" variant="tertiary" onPress={() => void save(retry)} /> : null}
  </Card>;
}
