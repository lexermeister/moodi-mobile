import { reloadAppAsync } from 'expo';
import { fetch as nativeFetch } from 'expo/fetch';
import { guestCredential, isWorkspaceId, scopedHeaders, workspaceOrigin, workspaceRequestUrl, type NativeGuest } from './nativeWorkspaceTransport';
import { resetActionReads } from '../actions/actionReadCache';

type Account = { userId: string; accessToken: () => Promise<string | undefined>; signOut: () => Promise<void> };
let guest: NativeGuest | undefined;
let account: Account | undefined;
let leaving = false;
let pushInstallation: string | undefined;

export function rememberPushInstallation(id: string | undefined) {
  pushInstallation = id;
}
let opening: Promise<boolean> | undefined;
const closingListeners = new Set<() => void>();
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
  for (const listener of closingListeners) listener();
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
    account = undefined;
    resetActionReads();
    // Reload JS, as on web, so no stale asynchronous work can run under a new identity.
    await reloadAppAsync('Closed Moodi workspace');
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
  const root = origin();
  // Start a fresh temporary native guest session for this app process.
  const response = await request(root + '/api/demo/session', { method: 'POST' }, new Headers({ Origin: root }));
  if (!response.ok) throw new Error('Could not open your demo workspace. Please try again.');
  const { workspace_id } = await response.json();
  const next = guestCredential(workspace_id, response.headers.get('set-cookie'));
  const check = await request(root + '/api/demo/session', undefined, scopedHeaders(root, undefined, next));
  if (check.status !== 204 || leaving) throw new Error('Could not resume your demo workspace.');
  resetActionReads();
  guest = next;
  return false;
}

export function openWorkspaceSession() {
  if (account || leaving) throw new Error('Leave your account before opening the demo.');
  if (guest) return Promise.resolve(false);
  opening ??= openGuest().finally(() => { opening = undefined; });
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
  const result = await request(workspaceRequestUrl(root, input, 'guest'), init, scopedHeaders(root, init?.headers, identity));
  if (leaving || guest !== identity) throw new Error('Your session ended.');
  if (result.headers.get('X-Moodi-Workspace-Changed') === '1') {
    void leaveWorkspace();
    throw new Error('Your workspace changed. Reopening Moodi.');
  }
  if (result.ok && init?.method && init.method.toUpperCase() !== 'GET') {
    writeListeners.forEach(listener => listener());
  }
  return result;
}

/** Both ways of leaving a workspace end in the same place here. */
export function setStartingOver(_value: boolean) {}

export function finishWorkspaceReset() { if (guest && !account) void leaveWorkspace(); }
