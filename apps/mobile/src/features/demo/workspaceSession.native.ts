import { reloadAppAsync } from 'expo';
import { fetch as nativeFetch } from 'expo/fetch';
import { guestCredential, isWorkspaceId, scopedHeaders, workspaceOrigin, workspaceRequestUrl, type NativeGuest } from './nativeWorkspaceTransport';
import { resetActionReads } from '../actions/actionReadCache';

type Account = { userId: string; accessToken: () => Promise<string | undefined>; signOut: () => Promise<void> };
let guest: NativeGuest | undefined;
let freshGuest = false;

/** A newly verified native workspace is empty and has no simulated clock yet. */
export function consumeFreshGuest() {
  const fresh = freshGuest;
  freshGuest = false;
  return fresh;
}
let account: Account | undefined;
let leaving = false;
let startingOver = false;
let resetCommitted = false;
let nextGuestToken: string | undefined;
let restartVersion = 0;
const restartListeners = new Set<() => void>();

export const getWorkspaceRestartVersion = () => restartVersion;
export function subscribeWorkspaceRestart(listener: () => void) {
  restartListeners.add(listener);
  return () => { restartListeners.delete(listener); };
}
let pushInstallation: string | undefined;

export function rememberPushInstallation(id: string | undefined) {
  pushInstallation = id;
}
let opening: Promise<boolean> | undefined;
const closingListeners = new Set<() => void>();
const guestExitedListeners = new Set<() => void>();
const guestRequests = new Set<AbortController>();
const writeListeners = new Set<() => void>();

/** Notify demo controls only after a successful guest write. */
export function watchWorkspaceWrites(listener: () => void) {
  writeListeners.add(listener);
  return () => { writeListeners.delete(listener); };
}

export function privateEntryEnabled() { return process.env.EXPO_PUBLIC_PRIVATE_ACCESS === '1'; }
export function isPrivateSession() { return !!account; }
export function workspacesEnabled() { return privateEntryEnabled() || process.env.EXPO_PUBLIC_WORKSPACES === '1'; }
const origin = () => workspaceOrigin(process.env.EXPO_PUBLIC_API_URL);
export function workspaceApiUrl() {
  if (!workspacesEnabled()) return undefined;
  return origin() + (account ? '/private-api' : '/api');
}
export function reminderDismissalScope() {
  return account ? `private:${account.userId}` : guest ? `guest:${guest.id}` : `standalone:${process.env.EXPO_PUBLIC_API_URL ?? 'local'}`;
}
export function workspaceStorageKey(key: string) {
  if (account) throw new Error('Private history requires account storage.');
  if (!workspacesEnabled()) return key;
  if (!guest || leaving) throw new Error('Wait for your demo workspace to open.');
  return `${key}.${guest.id}`;
}
export function rememberDemo() { /* Native guest credentials are intentionally in memory only. */ }
export function continuingDemo() { return !!guest && !leaving; }
export function subscribeWorkspaceClosing(listener: () => void) {
  closingListeners.add(listener);
  return () => { closingListeners.delete(listener); };
}
/** Native guest exit has a welcome screen to return to, without reloading Expo. */
export function subscribeGuestExited(listener: () => void) {
  guestExitedListeners.add(listener);
  return () => { guestExitedListeners.delete(listener); };
}
export function privateCacheScope() {
  if (!account || leaving) throw new Error('Sign in to your account.');
  return account.userId;
}

async function request(url: string, init: RequestInit | undefined, headers: Headers) {
  // Explicit credentials only; never follow redirects or use the system cookie jar.
  return nativeFetch(url, { ...init, headers, credentials: 'omit', redirect: 'error' });
}

export async function leaveWorkspace() {
  if (leaving) return;
  leaving = true;
  const oldAccount = account;
  const returnToWelcome = !oldAccount && privateEntryEnabled();
  for (const listener of closingListeners) listener();
  for (const controller of guestRequests) controller.abort();
  guestRequests.clear();
  try {
    if (oldAccount) {
      try {
        if (pushInstallation && isWorkspaceId(pushInstallation)) {
          const installation = pushInstallation;
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 1500);
          try {
            await Promise.race([
              (async () => {
                const token = await oldAccount.accessToken();
                if (token && !controller.signal.aborted) {
                  const root = origin();
                  await request(root + '/private-api/reminders/push/devices/' + installation,
                    { method: 'DELETE', signal: controller.signal }, scopedHeaders(root, undefined, token));
                }
              })(),
              new Promise(resolve => controller.signal.addEventListener('abort', resolve, { once: true })),
            ]);
          } catch { /* Continue signing out if the network is unavailable. */ }
          finally { clearTimeout(timer); pushInstallation = undefined; }
        }
        await Promise.race([oldAccount.signOut(), new Promise(resolve => setTimeout(resolve, 2000))]);
      }
      finally {
        const { clearPrivateAudioCache } = await import('../recordings/recordingStorage');
        await clearPrivateAudioCache(oldAccount.userId);
      }
    }
  } catch { /* A failed revocation must not restore the old UI or credentials. */ }
  finally {
    guest = undefined;
    freshGuest = false;
    account = undefined;
    startingOver = false;
    resetCommitted = false;
    nextGuestToken = undefined;
    opening = undefined;
    restartVersion += 1;
    resetActionReads();
    if (returnToWelcome) {
      // The old guest tree unmounts at the account gate. No old credential or pending
      // guest request can be reused by the next guest or an invited account.
      leaving = false;
      guestExitedListeners.forEach(listener => listener());
    } else {
      // Keep the existing private sign-out isolation and the no-welcome standalone fallback.
      await reloadAppAsync('Closed Moodi workspace');
    }
  }
}

async function privateRequest(identity: Account, input: RequestInfo | URL, init?: RequestInit) {
  const root = origin();
  const url = workspaceRequestUrl(root, input, 'private');
  const token = await identity.accessToken();
  if (!token || leaving) {
    if (account && !leaving) void leaveWorkspace();
    throw new Error('Please sign in again.');
  }
  return request(url, init, scopedHeaders(root, init?.headers, token));
}

export async function startPrivateSession(identity: Account) {
  if (!privateEntryEnabled() || guest || account || leaving || !isWorkspaceId(identity.userId)) throw new Error('Reopen Moodi.');
  const response = await privateRequest(identity, '/private-api/session');
  if (response.status === 403) throw new Error('An invitation is required. Check with your host.');
  if (!response.ok || (await response.json()).user_id !== identity.userId) throw new Error('Could not sign in to your private workspace. Please try again.');
  const { clearPrivateAudioCache } = await import('../recordings/recordingStorage');
  await clearPrivateAudioCache(identity.userId);
  if (leaving || guest || account) throw new Error('Reopen Moodi.');
  resetActionReads();
  account = identity;
}

async function openGuest() {
  const version = restartVersion;
  const root = origin();
  // Start a fresh temporary native guest session for this app process.
  const headers = new Headers({ Origin: root });
  // A successful DELETE rotates the cookie. Resume that exact fresh workspace instead of creating another.
  if (nextGuestToken) headers.set('Cookie', '__Host-moodi-workspace=' + nextGuestToken);
  const response = await request(root + '/api/demo/session', { method: 'POST' }, headers);
  if (!response.ok) throw new Error('Could not open your demo workspace. Please try again.');
  const { workspace_id } = await response.json();
  const next = guestCredential(workspace_id, response.headers.get('set-cookie'));
  const check = await request(root + '/api/demo/session', undefined, scopedHeaders(root, undefined, next));
  if (check.status !== 204 || leaving || version !== restartVersion) throw new Error('Could not resume your demo workspace.');
  guest = next;
  freshGuest = true;
  nextGuestToken = undefined;
  resetActionReads();
  return false;
}

export function openWorkspaceSession() {
  if (account || leaving) throw new Error('Leave your account before opening the demo.');
  if (guest) return Promise.resolve(false);
  if (!opening) {
    const pending = openGuest().finally(() => { if (opening === pending) opening = undefined; });
    opening = pending;
  }
  return opening;
}

export async function moodiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!workspacesEnabled()) return fetch(input, init);
  if (leaving) throw new Error('Closing this workspace.');
  if (account) {
    const identity = account;
    const result = await privateRequest(identity, input, init);
    if (leaving || account !== identity) throw new Error('Your session ended.');
    if (result.status === 401 || result.status === 403) {
      void leaveWorkspace();
      throw new Error('Please sign in again.');
    }
    return result;
  }
  if (!guest) throw new Error('Wait for your demo workspace to open.');
  const identity = guest;
  const root = origin();
  const url = workspaceRequestUrl(root, input, 'guest');
  const resetting = startingOver && init?.method === 'DELETE' && new URL(url).pathname === '/api/demo/data';
  if (startingOver && !resetting && new URL(url).pathname !== '/api/health') throw new Error('Restarting the demo.');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (init?.signal?.aborted) cancel();
  else init?.signal?.addEventListener('abort', cancel, { once: true });
  guestRequests.add(controller);
  let result: Response;
  try {
    result = await request(url, { ...init, signal: controller.signal }, scopedHeaders(root, init?.headers, identity));
  } finally {
    guestRequests.delete(controller);
    init?.signal?.removeEventListener('abort', cancel);
  }
  if (leaving || guest !== identity) throw new Error('Your session ended.');
  if (result.headers.get('X-Moodi-Workspace-Changed') === '1') {
    // The old workspace expires as soon as the reset rotates its cookie. A late poll must never close the app.
    if (!startingOver) void leaveWorkspace();
    throw new Error('Your workspace changed. Reopening Moodi.');
  }
  if (resetting && result.status === 204) {
    resetCommitted = true;
    try { nextGuestToken = guestCredential(identity.id, result.headers.get('set-cookie')).token; }
    catch { nextGuestToken = undefined; } // Missing cookie: open a new empty guest instead.
    return result;
  }
  if (startingOver && !resetting && new URL(url).pathname !== '/api/health') throw new Error('Restarting the demo.');
  if (result.ok && init?.method && init.method.toUpperCase() !== 'GET') {
    writeListeners.forEach(listener => listener());
  }
  return result;
}

export function setStartingOver(value: boolean) {
  if (!workspacesEnabled() || account) return;
  // A committed server reset cannot be rolled back, even if old local cache cleanup failed.
  if (!value && resetCommitted) { finishWorkspaceReset(); return; }
  startingOver = value;
  if (value) { resetCommitted = false; nextGuestToken = undefined; }
}

/** Remount only the guest tree, never the native application or private account. */
export function finishWorkspaceReset() {
  if (!guest || account || !resetCommitted) return;
  guest = undefined;
  freshGuest = false;
  startingOver = false;
  resetCommitted = false;
  resetActionReads();
  restartVersion += 1;
  restartListeners.forEach(listener => listener());
}
