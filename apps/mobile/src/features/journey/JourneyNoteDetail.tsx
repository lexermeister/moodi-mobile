import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '@/ui/alert';
import { Button, typography } from '@/ui/components';
import { EntrySheet } from '@/ui/EntrySheet';
import { fieldStyles } from '@/ui/fields';
import { theme } from '@/ui/theme';
import { todoDueDateLabel } from '../actions/todoDates';
import { ReminderToggle } from '../reminders/ReminderControls';
import { noteLimits, type JourneyNote, type JourneyNoteValues } from './journeyNotes';
import { deleteJourneyNote, noteErrorMessage, updateJourneyNote } from './journeyNotesApi';

/** One note, with everything the person can do with it. Only a saved change is shown as the note. */
export function JourneyNoteDetail({ note: opened, onClose, onChanged }: {
  note: JourneyNote; onClose: () => void; onChanged: () => void;
}) {
  const [note, setNote] = useState(opened);
  const [edit, setEdit] = useState<{ text: string; feeling: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const working = useRef(false);

  async function run(work: () => Promise<void>, fallback: string) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (cause) {
      setError(noteErrorMessage(cause, fallback));
    } finally {
      working.current = false;
      setBusy(false);
      setChoice(null);
      // After a conflict too, so opening the note again shows its current words.
      onChanged();
    }
  }
  const save = (values: Partial<JourneyNoteValues>) => run(async () => {
    setNote(await updateJourneyNote(note, values));
    setEdit(null);
  }, 'Could not save your note. Try again.');
  function remove() {
    Alert.alert('Delete this note?', 'You can’t undo this.', [
      { text: 'Keep note', style: 'cancel' },
      { text: 'Delete note', style: 'destructive', onPress: () => {
        void run(async () => { await deleteJourneyNote(note.id); onClose(); }, 'Could not delete your note. Try again.');
      } },
    ]);
  }

  const problem = error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null;
  if (edit) {
    const text = edit.text.trim();
    const feeling = edit.feeling.trim() || null;
    const unchanged = text === note.text && feeling === note.feeling;
    return <EntrySheet title="Edit note" closeLabel="Cancel" doneLabel="Cancel editing" onClose={() => {
      if (!busy) { setEdit(null); setError(null); }
    }} action={<Button label={busy ? 'Saving…' : 'Save changes'} disabled={busy || !text || unchanged}
      onPress={() => void save({ text, feeling })} />}>
      <Text style={fieldStyles.label}>Note</Text>
      <TextInput multiline autoFocus editable={!busy} accessibilityLabel="Note" maxLength={noteLimits.text}
        value={edit.text} onChangeText={value => setEdit({ ...edit, text: value })} style={styles.input} />
      <Text style={fieldStyles.label}>How you felt</Text>
      <TextInput multiline editable={!busy} accessibilityLabel="How you felt" maxLength={noteLimits.feeling} placeholder="Optional"
        placeholderTextColor={theme.colors.muted} value={edit.feeling}
        onChangeText={value => setEdit({ ...edit, feeling: value })} style={fieldStyles.control} />
      {problem}
    </EntrySheet>;
  }
  return <EntrySheet title="Note" doneLabel="Done viewing note" onClose={onClose}>
    <Text style={typography.secondary}>{todoDueDateLabel(note.day)}</Text>
    <Text selectable style={typography.body}>{note.text}</Text>
    {note.feeling ? <View style={styles.part}>
      <Text style={typography.secondary}>How you felt</Text>
      <Text selectable style={typography.body}>{note.feeling}</Text>
    </View> : null}
    <View style={styles.part}>
      <ReminderToggle label="Bring up next session" detail="A reminder for you. Your therapist doesn’t see this note."
        value={choice ?? note.for_session} disabled={busy}
        onValueChange={value => { setChoice(value); void save({ for_session: value }); }} />
    </View>
    {problem}
    <View style={styles.actions}>
      <Button variant="tertiary" label="Edit note" disabled={busy}
        onPress={() => { setError(null); setEdit({ text: note.text, feeling: note.feeling ?? '' }); }} />
      <Button variant="destructive" label="Delete note" disabled={busy} onPress={remove} />
    </View>
  </EntrySheet>;
}

const styles = StyleSheet.create({
  part: { gap: theme.spacing.tiny, borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: theme.spacing.compact },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: theme.spacing.small },
  input: { ...fieldStyles.control, minHeight: 120, textAlignVertical: 'top' },
});
