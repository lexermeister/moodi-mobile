import { useEffect, useState } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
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
  agent?: boolean;
};

export function TodoActionsSections({ actions, onOpen, embedded = false, agent = false }: Props) {
  const day = useLocalDay();
  const groups: Record<ReturnType<typeof todoStatus>, TodoAction[]> = { open: [], overdue: [], completed: [] };
  for (const action of actions) groups[todoStatus(action, day)].push(action);

  const sections = [
    { title: embedded ? null : 'To do', items: groups.open },
    { title: 'Overdue', items: groups.overdue },
    ...(!embedded ? [{ title: 'Completed', items: groups.completed }] : []),
  ];

  function renderRow(action: TodoAction) {
    return <TodoRow key={action.id} agent={agent} kind="todo" title={todoTitle(action.title, action.settings.exact_task)}
      subtitle={action.completed_at ? 'Completed' : todoScheduleLabel(action)} onPress={() => onOpen(action)} />;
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
