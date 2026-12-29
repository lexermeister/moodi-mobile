import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { continuingDemo, isPrivateSession, reminderDismissalScope, workspacesEnabled } from '../demo/workspaceSession.native';

export function supportsPushWorkspace() {
  return isPrivateSession() || !workspacesEnabled();
}

export function pushProjectId() {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ??
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
}

export function supportsDemoPushWorkspace() {
  return process.env.EXPO_PUBLIC_NATIVE_DEMO_CONTROLS === '1' && workspacesEnabled() &&
    !isPrivateSession() && continuingDemo();
}

function nativePushUnavailableReason() {
  if (!pushProjectId()) return "EAS project ID is missing.";
  if (!requireOptionalNativeModule("ExpoCrypto")) return "ExpoCrypto native module is missing.";
  if (!requireOptionalNativeModule("ExpoPushTokenManager")) return "ExpoPushTokenManager native module is missing.";
  return undefined;
}

export function pushUnavailableReason() {
  return supportsPushWorkspace() ? nativePushUnavailableReason() : "Push is unavailable in a guest workspace.";
}

export async function loadDemoNativePush() {
  if (!supportsDemoPushWorkspace()) throw new Error('Demo push is unavailable in this workspace.');
  const reason = nativePushUnavailableReason();
  if (reason) throw new Error(reason);
  return import('./pushNative.ios');
}

export function demoPushAvailable() {
  return supportsDemoPushWorkspace() && !nativePushUnavailableReason();
}

// A guest has no registered device to keep this with. Like the guest's credentials it stays in memory, for one workspace.
let detailsScope: string | undefined;

export function demoPushShowsDetails() {
  return supportsDemoPushWorkspace() && detailsScope === reminderDismissalScope();
}

export function setDemoPushDetails(enabled: boolean) {
  detailsScope = enabled && supportsDemoPushWorkspace() ? reminderDismissalScope() : undefined;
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
  const demo = supportsDemoPushWorkspace();
  if (demo ? nativePushUnavailableReason() : !pushAvailableInBuild()) return () => {};
  let active = true;
  let unsubscribe: (() => void) | undefined;
  void (demo ? loadDemoNativePush() : loadNativePush()).then(push => {
    if (active) unsubscribe = demo ? push?.subscribeToDemoPushReminder(open) : push?.subscribeToPushReminder(open);
  }).catch(() => { /* Older development builds may not include notifications. */ });
  return () => { active = false; unsubscribe?.(); };
}
