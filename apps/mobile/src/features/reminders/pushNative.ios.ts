import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { IosAuthorizationStatus } from 'expo-notifications';
import * as Notifications from 'expo-notifications';
import { AppState } from 'react-native';
import { getActionResetVersion } from '../actions/actionReadCache';
import { getPushDevice, registerPushDevice, unregisterPushDevice } from '../actions/actionsApi';
import { rememberPushInstallation } from '../demo/workspaceSession.native';
import { pushProjectId, supportsPushWorkspace } from './pushEnvironment.ios';

const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const installationFile = new File(Paths.document, 'moodi-push-installation');
let installationId: string | undefined;
let refreshing = false;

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
  async handleNotification(notification) {
    // In the foreground Moodi already presents a contextual reminder card.
    const show = !reminderId(notification.request.content.data) || AppState.currentState !== 'active';
    return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: false, shouldSetBadge: false };
  },
});

export function subscribeToPushReminder(open: (id: string) => void) {
  if (!supportsPushWorkspace()) return () => {};
  const reset = getActionResetVersion();
  function respond(response: Notifications.NotificationResponse) {
    const id = reminderId(response.notification.request.content.data);
    if (id && response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER &&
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
    } catch { /* Leave in-app reminders available if registration cannot be refreshed. */ }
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
