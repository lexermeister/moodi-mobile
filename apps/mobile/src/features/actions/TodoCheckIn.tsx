import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { completeTodo } from './actionsApi';
import { todoScheduleLabel } from './todoDates';
import { todoTitle, type TodoAction } from './todoTypes';

export function TodoCheckIn({ action, onClose, onSaved }: {
  action: TodoAction;
  onClose: () => void;
  onSaved: (action: TodoAction) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const completed = action.completed_at !== null;
  const title = todoTitle(action.title, action.settings.exact_task);
  const description = action.settings.exact_task.trim();
  const schedule = todoScheduleLabel(action);

  async function markAsDone() {
    if (completed || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      onSaved(await completeTodo(action.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not mark this to-do as done. Try again.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <View style={styles.root}>
    <View style={styles.header}>
      <Text style={styles.brand}>Moodi</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Close to-do"
        accessibilityState={{ disabled: busy }} disabled={busy} onPress={onClose} style={styles.close}>
        <Text style={styles.link}>Close</Text>
      </Pressable>
    </View>
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {description.toLowerCase().replace(/[.!?]$/, '') !== title.toLowerCase() ?
        <Text style={styles.body}>{description}</Text> : null}
      {completed ? <Text accessibilityLiveRegion="polite" style={styles.completed}>Completed</Text> :
        schedule ? <Text style={styles.body}>{schedule}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </ScrollView>
    {!completed ? <View style={styles.footer}>
      <Button label={busy ? 'Saving…' : 'Mark as done'} disabled={busy} onPress={() => void markAsDone()} />
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  header: {
    paddingLeft: 16, paddingRight: 8, paddingTop: 4,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
  },
  brand: { color: theme.colors.panelText, fontSize: 14, fontWeight: '800' },
  close: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 8 },
  link: { color: theme.colors.lavender, fontSize: 14, fontWeight: '700' },
  content: { gap: 10, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16 },
  title: { color: theme.colors.panelText, fontSize: 26, fontWeight: '800', letterSpacing: -0.7 },
  body: { color: theme.colors.panelMuted, fontSize: 15, lineHeight: 23 },
  completed: { color: theme.colors.lavender, fontSize: 15, fontWeight: '700' },
  error: { color: '#FFB7BF', fontSize: 14, lineHeight: 20 },
  footer: { paddingHorizontal: 16, paddingBottom: 16 },
});
