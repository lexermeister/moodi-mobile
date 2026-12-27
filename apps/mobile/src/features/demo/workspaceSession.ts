const lastWorkspaceKey = 'moodi.workspace';
const workspaceHeader = 'X-Moodi-Workspace';

let workspaceId: string | undefined;
const guestChoiceKey = 'moodi.useDemo';
const privateApi = '/private-api';

type Account = {
  userId: string;
  accessToken: () => Promise<string | undefined>;
  signOut: () => Promise<void>;
};

let account: Account | undefined;
let leaving = false;
let startingOver = false;
let inspectorAvailable = false;
const writeListeners = new Set<() => void>();

/** Hear about each change saved in the guest workspace. */
export function watchWorkspaceWrites(listener: () => void) {
  writeListeners.add(listener);
  return () => { writeListeners.delete(listener); };
}

export function agentInspectorEnabled() {
  return process.env.EXPO_PUBLIC_AGENT_INSPECTOR === '1' &&
    inspectorAvailable && !!workspaceId && !account && !leaving;
}

export function privateEntryEnabled() {
  return typeof document !== 'undefined' && process.env.EXPO_PUBLIC_PRIVATE_ACCESS === '1';
}

export function isPrivateSession() {
  return !!account;
}

export function rememberDemo() {
  try { sessionStorage.setItem(guestChoiceKey, '1'); } catch { /* Optional reload hint. */ }
}

export function continuingDemo() {
  try { return sessionStorage.getItem(guestChoiceKey) === '1'; } catch { return false; }
}

export async function leaveWorkspace() {
  if (leaving) return;
  leaving = true;
  try {
    try { sessionStorage.removeItem(guestChoiceKey); } catch { /* Nothing to restore. */ }
    if (account) {
      // Always drop page memory, including recording URLs and cached action reads.
      await Promise.race([account.signOut(), new Promise(resolve => setTimeout(resolve, 2000))]);
    }
  } catch {
    // The offline browser must still discard this tab's in-memory credentials.
  } finally {
    window.location.replace('/moodi');
  }
}

async function privateRequest(identity: Account, path: string, init?: RequestInit) {
  const token = await identity.accessToken();
  if (!token) {
    if (account) void leaveWorkspace();
    throw new Error('Please sign in again.');
  }
  const headers = new Headers(init?.headers);
  headers.delete(workspaceHeader);
  headers.set('Authorization', 'Bearer ' + token);
  return fetch(path, { ...init, headers, credentials: 'omit', redirect: 'error', cache: 'no-store' });
}

export async function startPrivateSession(identity: Account) {
  if (!privateEntryEnabled() || workspaceId || account || leaving) throw new Error('Reopen Moodi.');
  const response = await privateRequest(identity, privateApi + '/session');
  if (response.status === 403) throw new Error('An invitation is required. Check with your host.');
  if (!response.ok || (await response.json()).user_id !== identity.userId) {
    throw new Error('Could not sign in to your private workspace. Please try again.');
  }
  account = identity;
}

export function workspacesEnabled() {
  return privateEntryEnabled() || (typeof document !== 'undefined' && process.env.EXPO_PUBLIC_WORKSPACES === '1');
}

export function workspaceApiUrl() {
  if (account) return privateApi;
  return workspacesEnabled() ? '/api' : undefined;
}

export function reminderDismissalScope() {
  if (account) return `private:${account.userId}`;
  return workspaceId ? `guest:${workspaceId}` : `standalone:${process.env.EXPO_PUBLIC_API_URL ?? 'local'}`;
}

export function workspaceStorageKey(key: string) {
  if (account) throw new Error('Private history requires account storage.');
  return workspaceId ? `${key}.${workspaceId}` : key;
}

async function openWorkspace() {
  const response = await fetch('/api/demo/session', { method: 'POST', cache: 'no-store' });
  if (!response.ok) throw new Error('Could not open your demo workspace. Please try again.');
  const data = await response.json() as { workspace_id?: unknown; agent_inspector?: unknown };
  if (typeof data.workspace_id !== 'string' || !data.workspace_id) {
    throw new Error('Could not open your demo workspace. Please try again.');
  }
  const check = await fetch('/api/demo/session', {
    cache: 'no-store',
    headers: { [workspaceHeader]: data.workspace_id },
  });
  if (check.status !== 204) {
    throw new Error('Could not resume the workspace. Allow cookies for this site and try again.');
  }
  const previous = localStorage.getItem(lastWorkspaceKey);
  localStorage.setItem(lastWorkspaceKey, data.workspace_id);
  workspaceId = data.workspace_id;
  inspectorAvailable = data.agent_inspector === true;
  return previous !== null && previous !== workspaceId;
}

export function openWorkspaceSession() {
  if (account || leaving) throw new Error('Leave your account before opening the demo.');
  // Tabs share cookies. Serialize the first visit so two tabs can reuse the same session.
  return navigator.locks
    ? navigator.locks.request('moodi-workspace', openWorkspace)
    : openWorkspace();
}

export async function moodiFetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!workspacesEnabled()) return fetch(url, init);
  if (leaving) throw new Error('Closing this workspace.');
  if (account) {
    if (typeof url !== 'string' || !url.startsWith(privateApi + '/') ||
        !new URL(url, 'https://moodi.invalid').pathname.startsWith(privateApi + '/') ||
        url.startsWith(privateApi + '/demo/')) {
      throw new Error('Invalid private request.');
    }
    const response = await privateRequest(account, url, init);
    if (response.status === 401 || response.status === 403) {
      void leaveWorkspace();
      throw new Error('Please sign in again.');
    }
    return response;
  }
  if (!workspaceId) throw new Error('Wait for your demo workspace to open.');
  const headers = new Headers(init?.headers);
  headers.set(workspaceHeader, workspaceId);
  const showRun = agentInspectorEnabled() && init?.method === 'POST' && typeof url === 'string' &&
    (url === '/api/pre-session-insights' ||
      /^\/api\/actions\/[a-f0-9-]+\/entries\/[a-f0-9-]+\/(prepare|reflect|summary|confirm)$/.test(url)) &&
    window.matchMedia('(min-width: 1024px)').matches;
  if (showRun) {
    headers.set('X-Moodi-Agent', '1');
    window.dispatchEvent(new Event('moodi:agent-update'));
  }
  const response = await fetch(url, { ...init, headers, cache: 'no-store' }).finally(() => {
    if (showRun) window.dispatchEvent(new Event('moodi:agent-update'));
  });
  if (response.headers.get('X-Moodi-Workspace-Changed') === '1') {
    if (!startingOver) window.location.reload();
    throw new Error('Your workspace changed. Reopening the demo.');
  }
  if (agentInspectorEnabled() && response.ok && init?.method === 'PUT' &&
    typeof url === 'string' && url.startsWith('/api/recordings/')) {
    window.dispatchEvent(new Event('moodi:review-saved'));
  }
  if (response.ok && init?.method && init.method !== 'GET') writeListeners.forEach(listener => listener());
  return response;
}

/**
 * Starting over clears the workspace and then opens Home. A request sent in between hears that the workspace changed, and
 * reloading the current page then would replace that visit to Home.
 */
export function setStartingOver(value: boolean) { startingOver = value; }

export function finishWorkspaceReset() {
  if (!workspacesEnabled() || account) return;
  localStorage.removeItem(workspaceStorageKey('moodi.upcoming-session'));
  localStorage.removeItem(lastWorkspaceKey);
  window.location.replace('/moodi');
}

// Web resets by navigating to Home; only native remounts the guest tree in place.
export const getWorkspaceRestartVersion = () => 0;
export function subscribeWorkspaceRestart(_listener: () => void) { return () => {}; }

// The browser may be resuming a time-shifted workspace, so always read its clock before entry.
export function consumeFreshGuest() { return false; }
