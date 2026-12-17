import { privateHistory, savePrivateHistory } from '../demo/privateHistory.ts';
import { isPrivateSession, workspaceStorageKey } from '../demo/workspaceSession.ts';
const storageKey = 'moodi.pre-session-note';

export async function loadPreSessionNote(key: string): Promise<string> {
  if (isPrivateSession()) {
    const saved = await (await privateHistory('/note')).json();
    return saved?.key === key && typeof saved.note === 'string' ? saved.note : '';
  }
  const raw = localStorage.getItem(workspaceStorageKey(storageKey));
  if (!raw) return '';
  const saved = JSON.parse(raw);
  return saved.key === key && typeof saved.note === 'string' ? saved.note : '';
}

export async function savePreSessionNote(key: string, note: string) {
  if (isPrivateSession()) return savePrivateHistory('/note', { key, note });
  localStorage.setItem(workspaceStorageKey(storageKey), JSON.stringify({ key, note }));
}

export async function clearPreSessionNote() {
  if (isPrivateSession()) throw new Error('Leave your account before restarting the demo.');
  localStorage.removeItem(workspaceStorageKey(storageKey));
}
