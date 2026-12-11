import { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { typography } from '@/ui/components';
import { TodoRow } from '@/ui/TodoRow';
import { theme } from '@/ui/theme';
import { calendarDateValue } from '../journey/upcomingSessionDateTime';
import { todoScheduleLabel, todoStatus } from './todoDates';
import { todoTitle, type TodoAction } from './todoTypes';

function useLocalDay() {
  const [day, setDay] = useState(() => calendarDateValue(new Date()));
  useEffect(() => {
    let midnight: ReturnType<typeof setTimeout>;

    function updateDay() {
      clearTimeout(midnight);
      const now = new Date();
      setDay(calendarDateValue(now));
      const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      midnight = setTimeout(updateDay, nextDay.getTime() - now.getTime());
    }

    updateDay();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') updateDay();
    });
    return () => {
      clearTimeout(midnight);
      subscription.remove();
    };
  }, []);
  return day;
}

type Props = {
  actions: TodoAction[];
  onOpen: (action: TodoAction) => void;
  embedded?: boolean;
};

export function TodoActionsSections({ actions, onOpen, embedded = false }: Props) {
  const day = useLocalDay();
  const [completedExpanded, setCompletedExpanded] = useState(false);
  const groups: Record<ReturnType<typeof todoStatus>, TodoAction[]> = { open: [], overdue: [], completed: [] };
  for (const action of actions) groups[todoStatus(action, day)].push(action);

  const sections = [
    { title: embedded ? null : 'To do', items: groups.open },
    { title: 'Overdue', items: groups.overdue },
    ...(!embedded ? [{ title: 'Completed', items: groups.completed }] : []),
  ];

  function renderRow(action: TodoAction) {
    return <TodoRow key={action.id} kind="todo" title={todoTitle(action.title, action.settings.exact_task)}
      subtitle={action.completed_at ? 'Completed' : todoScheduleLabel(action)} onPress={() => onOpen(action)} />;
  }

  return <>
    {sections.filter(({ items }) => items.length > 0).map(({ title, items }) =>
      <View key={title ?? 'open'} style={styles.section}>
        {title ? <Text accessibilityRole="header" style={typography.heading}>{title}</Text> : null}
        {items.map(renderRow)}
      </View>,
    )}
    {embedded && groups.completed.length ? <View style={styles.section}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: completedExpanded }}
        style={styles.completedToggle} onPress={() => setCompletedExpanded(value => !value)}>
        <Text style={typography.heading}>Completed to-dos ({groups.completed.length})</Text>
        <Text aria-hidden style={typography.body}>{completedExpanded ? '⌃' : '⌄'}</Text>
      </Pressable>
      {completedExpanded ? groups.completed.map(renderRow) : null}
    </View> : null}
  </>;
}

const styles = StyleSheet.create({
  section: { gap: theme.spacing.small },
  completedToggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
