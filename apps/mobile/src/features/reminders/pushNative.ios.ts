import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { IosAuthorizationStatus } from 'expo-notifications';
import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';
import { getActionResetVersion } from '../actions/actionReadCache';
import { getPushDevice, registerPushDevice, unregisterPushDevice } from '../actions/actionsApi';
import { rememberPushInstallation, reminderDismissalScope } from '../demo/workspaceSession.native';
import { pushProjectId, supportsPushWorkspace, supportsDemoPushWorkspace } from './pushEnvironment.ios';

import { acceptedDemoPush, demoPushMessage, type DemoPushCard } from './demoPushDomain';

const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const installationFile = new File(Paths.document, 'moodi-push-installation');
let installationId: string | undefined;
let refreshing = false;
// Intentionally process-local: a demo tap cannot be replayed into a different workspace.
const demoPushIds = new Map<string, string>();

export const getPushPermissions = Notifications.getPermissionsAsync;
export const requestPushPermissions = () => Notifications.requestPermissionsAsync({ ios: { allowAlert: true } });

export function installation() {
  if (!installationId) {
    const saved = installationFile.exists ? installationFile.textSync().trim() : '';
    installationId = uuidPattern.test(saved) ? saved : randomUUID();
    if (installationId !== saved) {
      installationFile.create({ overwrite: true });
      installationFile.write(installationId);
    }
  }
  rememberPushInstallation(installationId);
  return installationId;
}

export function notificationsAllowed(permission: Notifications.NotificationPermissionsStatus) {
  return permission.granted || permission.ios?.status === IosAuthorizationStatus.PROVISIONAL ||
    permission.ios?.status === IosAuthorizationStatus.EPHEMERAL;
}

export async function enablePush(id: string, permission: Notifications.NotificationPermissionsStatus, renewOnly = false) {
  const projectId = pushProjectId();
  if (!projectId || !notificationsAllowed(permission)) return false;
  const reset = getActionResetVersion();
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  if (reset !== getActionResetVersion() || !supportsPushWorkspace()) return false;
  await registerPushDevice(id, data, renewOnly);
  return true;
}

function reminderId(data: Record<string, unknown> | undefined) {
  return typeof data?.reminderId === 'string' && uuidPattern.test(data.reminderId)
    ? data.reminderId : undefined;
}

Notifications.setNotificationHandler({
  async handleNotification() {
    // iPhone has no in-app reminder card, so notifications also appear while Moodi is open.
    return { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false };
  },
});

/** Shows what a reminder looks like on this iPhone. Resolves to false when notifications are not allowed. */
export async function sendTestReminder() {
  if (!notificationsAllowed(await getPushPermissions())) return false;
  const details = await getPushDevice(installation()).then(device => device.details, () => false);
  await Notifications.scheduleNotificationAsync({
    content: details
      ? { title: 'Time for your check-in', body: 'Take a moment to reflect on how your day has been.' }
      : { title: 'Moodi', body: 'You have a reminder in Moodi.' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 2 },
  });
  return true;
}

export function subscribeToPushReminder(open: (id: string) => void) {
  if (!supportsPushWorkspace()) return () => {};
  const reset = getActionResetVersion();
  function respond(response: Notifications.NotificationResponse) {
    const id = reminderId(response.notification.request.content.data);
    if (id && response.notification.request.content.data?.demo !== true && response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER &&
        reset === getActionResetVersion()) {
      Notifications.clearLastNotificationResponse();
      open(id);
    }
  }

  async function refresh(devicePushToken?: Notifications.DevicePushToken) {
    if (refreshing || !pushProjectId()) return;
    refreshing = true;
    try {
      const id = installation();
      const { registered } = await getPushDevice(id);
      if (!registered || reset !== getActionResetVersion()) return;
      const permission = await Notifications.getPermissionsAsync();
      if (!notificationsAllowed(permission)) {
        await unregisterPushDevice(id);
      } else if (devicePushToken) {
        const { data } = await Notifications.getExpoPushTokenAsync({
          projectId: pushProjectId(), devicePushToken,
        });
        if (reset === getActionResetVersion()) await registerPushDevice(id, data, true);
      } else {
        await enablePush(id, permission, true);
      }
    } catch { /* The next time Moodi opens it tries to refresh the registration again. */ }
    finally { refreshing = false; }
  }

  const response = Notifications.addNotificationResponseReceivedListener(respond);
  const last = Notifications.getLastNotificationResponse();
  if (last) respond(last);
  const appState = AppState.addEventListener('change', state => {
    if (state === 'active') void refresh();
  });
  const token = Notifications.addPushTokenListener(value => { void refresh(value); });
  if (AppState.currentState === 'active') void refresh();
  return () => { response.remove(); appState.remove(); token.remove(); };
}

/** Demo-only remote push, sent through Expo/APNs to this device's own token.
 * No guest registration, access token, stored device token or real session details.
 * Normal private/standalone pushes still come from the backend. */
export async function prepareDemoPush() {
  if (!supportsDemoPushWorkspace()) throw new Error('Demo push is unavailable in this workspace.');
  const scope = reminderDismissalScope();
  const reset = getActionResetVersion();
  const current = () => supportsDemoPushWorkspace() && scope === reminderDismissalScope() &&
    reset === getActionResetVersion();
  const projectId = pushProjectId();
  if (!projectId) throw new Error('EAS project ID is missing.');
  let permission = await getPushPermissions();
  if (!notificationsAllowed(permission) && permission.canAskAgain) permission = await requestPushPermissions();
  if (!notificationsAllowed(permission)) throw new Error('Allow Moodi notifications in iPhone Settings, then try again.');
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  if (!current()) throw new Error('Your demo workspace changed.');
  return async (card: DemoPushCard) => {
    if (!current() || !uuidPattern.test(card.id)) throw new Error('Your demo reminder is unavailable.');
    if (demoPushIds.has(card.id)) return;
    demoPushIds.set(card.id, scope);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(demoPushMessage(token, card)), signal: controller.signal,
      });
      if (!response.ok || !acceptedDemoPush(await response.json())) throw new Error('Expo rejected the notification.');
    } catch {
      // Ambiguous transport failures may already have sent a push, so never automatically retry.
      throw new Error('Demo reminder prepared, but iPhone push could not be confirmed. The action is still on Today.');
    } finally { clearTimeout(timer); }
  };
}

export function subscribeToDemoPushReminder(open: (id: string) => void) {
  if (!supportsDemoPushWorkspace()) return () => {};
  const reset = getActionResetVersion();
  const scope = reminderDismissalScope();
  function respond(response: Notifications.NotificationResponse) {
    const data = response.notification.request.content.data;
    const id = reminderId(data);
    if (data?.demo !== true || !id || demoPushIds.get(id) !== scope ||
        response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER ||
        reset !== getActionResetVersion() || scope !== reminderDismissalScope() ||
        !supportsDemoPushWorkspace()) return;
    demoPushIds.delete(id);
    Notifications.clearLastNotificationResponse();
    open(id);
  }
  const response = Notifications.addNotificationResponseReceivedListener(respond);
  const last = Notifications.getLastNotificationResponse();
  if (last) respond(last);
  return () => response.remove();
}
