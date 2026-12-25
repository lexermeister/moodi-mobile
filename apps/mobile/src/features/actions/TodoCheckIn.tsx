import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { AgreedTask } from './AgreedTask';
import { GuidedActionFooter, guidedStyles } from './GuidedActionUI';
import { completeTodo } from './actionsApi';
import { todoOccurrenceDate, todoOccurrenceCompleted, todoDueDateLabel, todoScheduleLabel } from './todoDates';
import { todoTitle, type TodoAction } from './todoTypes';

export function TodoCheckIn({ action, occurrenceDate, onSaved }: {
  action: TodoAction;
  occurrenceDate?: string | null;
  onSaved: (action: TodoAction) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const occurrence = occurrenceDate ?? todoOccurrenceDate(action);
  const completed = occurrence ? todoOccurrenceCompleted(action, occurrence) : action.completed_at !== null;
  const canComplete = !completed && (!action.schedule?.repeat || Boolean(occurrence));
  const title = todoTitle(action.title, action.settings.exact_task);
  const description = action.settings.exact_task.trim();
  const schedule = todoScheduleLabel(action, occurrence);

  async function markAsDone() {
    if (!canComplete || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    try {
      onSaved(await completeTodo(action.id, occurrence));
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
        <AgreedTask dark task={description} /> : null}
      {completed ? <Text accessibilityLiveRegion="polite" style={styles.completed}>{occurrence ? 'Completed · ' + todoDueDateLabel(occurrence) : 'Completed'}</Text> :
        schedule ? <Text style={styles.body}>{schedule}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </ScrollView>
    {canComplete ? <GuidedActionFooter>
      <Button agent label={busy ? 'Saving…' : 'Mark as done'} disabled={busy} onPress={() => void markAsDone()} />
    </GuidedActionFooter> : null}
  </View>;
}

const styles = StyleSheet.create({
  root: { flexShrink: 1, minHeight: 0 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: guidedStyles.content,
  title: guidedStyles.title,
  body: guidedStyles.body,
  completed: { color: theme.colors.lavender, ...theme.type.label },
  error: guidedStyles.error,
});
