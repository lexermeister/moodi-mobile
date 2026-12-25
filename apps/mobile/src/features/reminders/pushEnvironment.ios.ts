import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { isPrivateSession, workspacesEnabled } from '../demo/workspaceSession.native';

export function supportsPushWorkspace() {
  return isPrivateSession() || !workspacesEnabled();
}

export function pushProjectId() {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ??
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
}

export function pushUnavailableReason() {
  if (!supportsPushWorkspace()) return "Push is unavailable in a guest workspace.";
  if (!pushProjectId()) return "EAS project ID is missing.";
  if (!requireOptionalNativeModule("ExpoCrypto")) return "ExpoCrypto native module is missing.";
  if (!requireOptionalNativeModule("ExpoPushTokenManager")) return "ExpoPushTokenManager native module is missing.";
  return undefined;
}

export function pushAvailableInBuild() {
  return !pushUnavailableReason();
}

export async function loadNativePush() {
  if (pushAvailableInBuild()) return import('./pushNative.ios');
}

export async function sendTestReminder() {
  return await (await loadNativePush())?.sendTestReminder() ?? false;
}

export function watchPushReminder(open: (id: string) => void) {
  if (!pushAvailableInBuild()) return () => {};
  let active = true;
  let unsubscribe: (() => void) | undefined;
  void loadNativePush().then(push => {
    if (active) unsubscribe = push?.subscribeToPushReminder(open);
  }).catch(() => { /* Older development builds may not include notifications. */ });
  return () => { active = false; unsubscribe?.(); };
}
