import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { todoDueDateLabel } from '../actions/todoDates';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { ReminderToggle } from '../reminders/ReminderControls';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { JourneyNoteDetail } from './JourneyNoteDetail';
import { latestNotes, notesSince, type JourneyNote } from './journeyNotes';
import { listJourneyNotes, noteErrorMessage, updateJourneyNote } from './journeyNotesApi';

/** Notes someone could bring up next time. Each one stays out of the plan until they turn it on. */
export function SessionNotes({ since }: { since: string | null }) {
  const { entryVersion, refreshActions } = useMoodiPanel();
  const { data, error, loading, retry } = useFocusedActionData(listJourneyNotes, entryVersion);
  const [opened, setOpened] = useState<JourneyNote | null>(null);
  const [saving, setSaving] = useState<{ id: string; value: boolean } | null>(null);
  const [saved, setSaved] = useState<JourneyNote[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const working = useRef(false);
  const notes = notesSince(latestNotes(data ?? [], saved), since);

  async function choose(note: JourneyNote, for_session: boolean) {
    if (working.current) return;
    working.current = true;
    setSaving({ id: note.id, value: for_session });
    setProblem(null);
    try {
      const updated = await updateJourneyNote(note, { for_session });
      setSaved(items => [...items.filter(item => item.id !== updated.id), updated]);
    } catch (cause) {
      setProblem(noteErrorMessage(cause, 'Could not save your choice. Try again.'));
    } finally {
      working.current = false;
      setSaving(null);
      refreshActions();
    }
  }

  if (loading) return null;
  if (error && !data) return <Card>
    <Text accessibilityRole="alert" style={typography.error}>Could not load your notes.</Text>
    <Button secondary label="Try again" accessibilityLabel="Try loading notes again" onPress={retry} />
  </Card>;
  if (!notes.length && !opened) return null;
  return <Card>
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={typography.heading}>Your notes</Text>
      <Text style={typography.secondary}>Turn on any you want to bring up. Your therapist doesn’t see them here.</Text>
    </View>
    {notes.map(note => <View key={note.id} style={styles.note}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${todoDueDateLabel(note.day)}. ${note.text}`}
        accessibilityHint="Opens the note to edit or delete it" onPress={() => setOpened(note)}
        style={({ pressed }) => pressed && styles.pressed}>
        <Text style={typography.caption}>{todoDueDateLabel(note.day)}</Text>
        <Text numberOfLines={3} style={typography.body}>{note.text}</Text>
        {note.feeling ? <Text numberOfLines={2} style={typography.secondary}>{note.feeling}</Text> : null}
      </Pressable>
      <ReminderToggle label="Bring up" accessibilityLabel={`Bring up: ${note.text}`} value={saving?.id === note.id ? saving.value : note.for_session}
        disabled={saving !== null} onValueChange={value => void choose(note, value)} />
    </View>)}
    {problem ? <Text accessibilityRole="alert" style={typography.error}>{problem}</Text> : null}
    {opened ? <JourneyNoteDetail note={opened} onClose={() => setOpened(null)} onChanged={refreshActions} /> : null}
  </Card>;
}

const styles = StyleSheet.create({
  heading: { gap: theme.spacing.tiny },
  note: { gap: theme.spacing.tiny, borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: theme.spacing.compact },
  pressed: { opacity: 0.6 },
});
