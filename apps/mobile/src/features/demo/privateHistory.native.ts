import { isPrivateSession, moodiFetch } from './workspaceSession.native';

export async function privateHistory(path: string, init?: RequestInit) {
  if (!isPrivateSession()) throw new Error('Sign in to view private history.');
  const response = await moodiFetch('/private-api' + path, init);
  if (!response.ok) throw new Error('Could not access your private history. Please try again.');
  return response;
}

export async function savePrivateHistory(path: '/schedule' | '/note', value: unknown) {
  const response = await privateHistory(path, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value),
  });
  if (response.status !== 204) throw new Error('Your changes could not be saved.');
}
