import { StyleSheet, Text, View } from 'react-native';
import { typography } from '@/ui/components';
import { TodoRow } from '@/ui/TodoRow';
import { theme } from '@/ui/theme';
import { todoOccurrenceDate, todoScheduleLabel, todoStatus } from './todoDates';
import { todoTitle, type TodoAction } from './todoTypes';
import { useLocalDay } from './useLocalDay';

type OpenTodo = (action: TodoAction, occurrenceDate?: string | null) => void;

export function TodoActionRow({ action, when, onOpen }: { action: TodoAction; when?: string; onOpen: OpenTodo }) {
  const status = todoStatus(action, useLocalDay());
  const occurrence = todoOccurrenceDate(action);
  return <TodoRow kind="todo" title={todoTitle(action.title, action.settings.exact_task)} when={when}
    subtitle={status === 'completed' ? (action.schedule?.repeat ? 'Completed today' : 'Completed') : todoScheduleLabel(action, occurrence)}
    onPress={() => onOpen(action, occurrence)} />;
}

export function TodoActionsSections({ actions, onOpen }: { actions: TodoAction[]; onOpen: OpenTodo }) {
  const day = useLocalDay();
  const groups: Record<ReturnType<typeof todoStatus>, TodoAction[]> = { open: [], overdue: [], completed: [], scheduled: [] };
  for (const action of actions) groups[todoStatus(action, day)].push(action);

  const sections = [
    { title: 'To do', items: groups.open },
    { title: 'Overdue', items: groups.overdue },
    { title: 'Scheduled', items: groups.scheduled },
    { title: 'Completed', items: groups.completed },
  ];

  return <>
    {sections.filter(({ items }) => items.length > 0).map(({ title, items }) =>
      <View key={title} style={styles.section}>
        <Text accessibilityRole="header" style={typography.heading}>{title}</Text>
        {items.map(action => <TodoActionRow key={action.id} action={action} onOpen={onOpen} />)}
      </View>,
    )}
  </>;
}

const styles = StyleSheet.create({
  section: { gap: theme.spacing.small },
});
