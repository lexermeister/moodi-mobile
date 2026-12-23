import { File, Paths } from 'expo-file-system';
import { isPrivateSession, workspaceStorageKey } from '../demo/workspaceSession.native';
import { privateHistory, savePrivateHistory } from '../demo/privateHistory.native';

function noteFile() { return new File(Paths.document, workspaceStorageKey('pre-session-note.json')); }

export async function loadPreSessionNote(key: string): Promise<string> {
  if (isPrivateSession()) {
    const saved = await (await privateHistory('/note')).json();
    return saved?.key === key && typeof saved.note === 'string' ? saved.note : '';
  }
  const file = noteFile();
  if (!file.exists) return '';
  const saved = JSON.parse(await file.text());
  return saved.key === key && typeof saved.note === 'string' ? saved.note : '';
}

export async function savePreSessionNote(key: string, note: string) {
  if (isPrivateSession()) return savePrivateHistory('/note', { key, note });
  const file = noteFile();
  const temporary = new File(Paths.document, workspaceStorageKey(`pre-session-note-${Date.now()}.tmp`));
  let moved = false;
  try {
    temporary.create({ overwrite: true });
    await temporary.write(JSON.stringify({ key, note }));
    await temporary.move(file, { overwrite: true });
    moved = true;
  } finally {
    if (!moved && temporary.exists) temporary.delete();
  }
}

export async function clearPreSessionNote() {
  if (isPrivateSession()) throw new Error('Leave your account before restarting the demo.');
  const file = noteFile();
  if (file.exists) await file.delete();
}
