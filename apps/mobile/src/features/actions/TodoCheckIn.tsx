import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { completeTodo } from './actionsApi';
import { todoScheduleLabel } from './todoDates';
import { todoTitle, type TodoAction } from './todoTypes';

export function TodoCheckIn({ action, onSaved }: {
  action: TodoAction;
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
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {description.toLowerCase().replace(/[.!?]$/, '') !== title.toLowerCase() ?
        <Text style={styles.body}>{description}</Text> : null}
      {completed ? <Text accessibilityLiveRegion="polite" style={styles.completed}>Completed</Text> :
        schedule ? <Text style={styles.body}>{schedule}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </ScrollView>
    {!completed ? <View style={styles.footer}>
      <Button agent label={busy ? 'Saving…' : 'Mark as done'} disabled={busy} onPress={() => void markAsDone()} />
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  root: { flexShrink: 1, minHeight: 0 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: theme.spacing.compact, padding: theme.spacing.medium },
  title: { color: theme.colors.panelText, ...theme.type.detail },
  body: { color: theme.colors.panelMuted, ...theme.type.body },
  completed: { color: theme.colors.lavender, ...theme.type.label },
  error: { color: theme.colors.panelError, ...theme.type.secondary },
  footer: { paddingHorizontal: theme.spacing.medium, paddingBottom: theme.spacing.medium },
});
