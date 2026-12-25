import { StyleSheet, Text, View } from 'react-native';
import { typography } from '@/ui/components';
import { TodoRow } from '@/ui/TodoRow';
import { theme } from '@/ui/theme';
import { todoOccurrenceDate, todoScheduleLabel, todoStatus } from './todoDates';
import { todoTitle, type TodoAction } from './todoTypes';
import { useLocalDay } from './useLocalDay';

type Props = {
  actions: TodoAction[];
  onOpen: (action: TodoAction, occurrenceDate?: string | null) => void;
  embedded?: boolean;
  agent?: boolean;
};

export function TodoActionsSections({ actions, onOpen, embedded = false, agent = false }: Props) {
  const day = useLocalDay();
  const groups: Record<ReturnType<typeof todoStatus>, TodoAction[]> = { open: [], overdue: [], completed: [], scheduled: [] };
  for (const action of actions) groups[todoStatus(action, day)].push(action);

  const sections = [
    { title: embedded ? null : 'To do', items: groups.open },
    { title: 'Overdue', items: groups.overdue },
    ...(!embedded ? [{ title: 'Scheduled', items: groups.scheduled }, { title: 'Completed', items: groups.completed }] : []),
  ];

  function renderRow(action: TodoAction) {
    const status = todoStatus(action, day);
    const occurrence = todoOccurrenceDate(action);
    return <TodoRow key={action.id} agent={agent} kind="todo" title={todoTitle(action.title, action.settings.exact_task)}
      subtitle={status === 'completed' ? (action.schedule?.repeat ? 'Completed today' : 'Completed') : todoScheduleLabel(action, occurrence)} onPress={() => onOpen(action, occurrence)} />;
  }

  return <>
    {sections.filter(({ items }) => items.length > 0).map(({ title, items }) =>
      <View key={title ?? 'open'} style={styles.section}>
        {title ? <Text accessibilityRole="header" style={[typography.heading, agent && styles.agentHeading]}>{title}</Text> : null}
        {items.map(renderRow)}
      </View>,
    )}
  </>;
}

const styles = StyleSheet.create({
  section: { gap: theme.spacing.small },
  agentHeading: { color: theme.colors.panelText },
});
