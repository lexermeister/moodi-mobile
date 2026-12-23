// Native clients have no browser origin or HttpOnly cookie jar. Keep the guest
// credential in memory and send it only to the configured HTTPS Moodi origin.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cookieName = '__Host-moodi-workspace';

export type NativeGuest = { id: string; token: string };

export function workspaceOrigin(value: string | undefined) {
  const normalized = value?.trim().replace(/\/+$/, '');
  if (!normalized || !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(normalized)) {
    throw new Error('Configure the HTTPS Moodi workspace origin.');
  }
  return new URL(normalized).origin;
}

export function workspaceRequestUrl(origin: string, input: RequestInfo | URL, scope: 'guest' | 'private') {
  if (typeof input !== 'string' || input.includes('\\')) throw new Error('Invalid Moodi request.');
  const url = new URL(input, origin);
  const prefix = scope === 'guest' ? '/api/' : '/private-api/';
  if (url.origin !== origin || url.username || url.password || !url.pathname.startsWith(prefix) ||
      /%(?:2f|5c|2e)/i.test(url.pathname) ||
      (scope === 'private' && /^\/private-api\/demo(?:\/|$)/.test(url.pathname))) {
    throw new Error('Invalid Moodi request.');
  }
  return url.href;
}

export function guestCredential(id: unknown, setCookie: string | null): NativeGuest {
  const token = setCookie?.match(/(?:^|,\s*)__Host-moodi-workspace=([A-Za-z0-9_-]+)(?:;|$)/)?.[1];
  if (typeof id !== 'string' || !uuid.test(id) || !token || token.length !== 43) {
    throw new Error('Could not open your demo workspace.');
  }
  return { id, token };
}

export function scopedHeaders(origin: string, supplied: HeadersInit | undefined, identity: NativeGuest | string) {
  const headers = new Headers(supplied);
  headers.delete('Cookie');
  headers.delete('Authorization');
  headers.delete('X-Moodi-Workspace');
  headers.delete('Origin');
  if (typeof identity === 'string') {
    headers.set('Authorization', 'Bearer ' + identity);
  } else {
    headers.set('Origin', origin);
    headers.set('Cookie', cookieName + '=' + identity.token);
    headers.set('X-Moodi-Workspace', identity.id);
  }
  return headers;
}

export function isWorkspaceId(value: string) { return uuid.test(value); }
