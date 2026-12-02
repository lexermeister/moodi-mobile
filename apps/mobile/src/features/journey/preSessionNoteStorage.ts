import { File, Paths } from 'expo-file-system';

const noteFile = new File(Paths.document, 'pre-session-note.json');

export async function loadPreSessionNote(key: string): Promise<string> {
  if (!noteFile.exists) return '';
  const saved = JSON.parse(await noteFile.text());
  return saved.key === key && typeof saved.note === 'string' ? saved.note : '';
}

export async function savePreSessionNote(key: string, note: string) {
  const temporary = new File(Paths.document, `pre-session-note-${Date.now()}.tmp`);
  let moved = false;
  try {
    temporary.create({ overwrite: true });
    await temporary.write(JSON.stringify({ key, note }));
    await temporary.move(noteFile, { overwrite: true });
    moved = true;
  } finally {
    if (!moved && temporary.exists) temporary.delete();
  }
}

export async function clearPreSessionNote() {
  if (noteFile.exists) await noteFile.delete();
}
