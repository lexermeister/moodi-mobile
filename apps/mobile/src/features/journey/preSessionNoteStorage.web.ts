const storageKey = 'moodi.pre-session-note';

export async function loadPreSessionNote(key: string): Promise<string> {
  const raw = localStorage.getItem(storageKey);
  if (!raw) return '';
  const saved = JSON.parse(raw);
  return saved.key === key && typeof saved.note === 'string' ? saved.note : '';
}

export async function savePreSessionNote(key: string, note: string) {
  localStorage.setItem(storageKey, JSON.stringify({ key, note }));
}

export async function clearPreSessionNote() {
  localStorage.removeItem(storageKey);
}
