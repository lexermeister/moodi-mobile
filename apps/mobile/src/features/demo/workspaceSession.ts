const lastWorkspaceKey = 'moodi.workspace';
const workspaceHeader = 'X-Moodi-Workspace';

let workspaceId: string | undefined;

export function workspacesEnabled() {
  return typeof document !== 'undefined' && process.env.EXPO_PUBLIC_WORKSPACES === '1';
}

export function workspaceApiUrl() {
  return workspacesEnabled() ? '/api' : undefined;
}

export function workspaceStorageKey(key: string) {
  return workspaceId ? `${key}.${workspaceId}` : key;
}

async function openWorkspace() {
  const response = await fetch('/api/demo/session', { method: 'POST', cache: 'no-store' });
  if (!response.ok) throw new Error('Could not open your demo workspace. Please try again.');
  const data = await response.json() as { workspace_id?: unknown };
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
  return previous !== null && previous !== workspaceId;
}

export function openWorkspaceSession() {
  // Tabs share cookies. Serialize the first visit so two tabs can reuse the same session.
  return navigator.locks
    ? navigator.locks.request('moodi-workspace', openWorkspace)
    : openWorkspace();
}

export async function moodiFetch(url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!workspacesEnabled()) return fetch(url, init);
  if (!workspaceId) throw new Error('Wait for your demo workspace to open.');
  const headers = new Headers(init?.headers);
  headers.set(workspaceHeader, workspaceId);
  const response = await fetch(url, { ...init, headers, cache: 'no-store' });
  if (response.headers.get('X-Moodi-Workspace-Changed') === '1') {
    window.location.reload();
    throw new Error('Your workspace changed. Reopening the demo.');
  }
  return response;
}

export function finishWorkspaceReset() {
  if (!workspacesEnabled()) return;
  localStorage.removeItem(workspaceStorageKey('moodi.upcoming-session'));
  localStorage.removeItem(lastWorkspaceKey);
  window.location.replace('/moodi');
}
