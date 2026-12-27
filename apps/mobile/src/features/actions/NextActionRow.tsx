import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { EntrySheet } from '@/ui/EntrySheet';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { TodoRow } from '@/ui/TodoRow';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { actionKinds, actionTitle } from './actionPresentation';
import { alertLabel, scheduleSummary } from './actionSchedule';
import { foreignScheduleZoneLabel } from './scheduleFormatting';
import { repeatLabel } from './repeatSchedule';
import { isOneOffTodo, type NextRow } from './homeRows';
import { TodoActionRow } from './TodoActionsSections';

/** Planned for a later day. Only today's check-in can be logged, so this opens the plan and its next date. */
export function NextActionRow({ row: { action, day, when } }: { row: NextRow }) {
  const router = useRouter();
  const [preview, setPreview] = useState(false);
  const { openTodoAction } = useMoodiPanel();
  // A one-off can be finished ahead of its deadline, and its own page says when it is due.
  if (isOneOffTodo(action)) return <TodoActionRow action={action} when={when} onOpen={openTodoAction} />;
  const title = actionTitle(action);
  const schedule = action.schedule;
  const next = schedule && [scheduleSummary({ ...schedule, date: day, repeat: null, alert: 'off' }),
    foreignScheduleZoneLabel(schedule.time_zone)].filter(Boolean).join(' · ');
  const task = action.settings.exact_task.trim();
  const rhythm = schedule && repeatLabel(schedule);
  return <>
    <TodoRow kind={actionKinds[action.type]} title={actionTitle(action)} when={when}
      subtitle={next}
      onPress={() => setPreview(true)} />
    {preview ? <EntrySheet title={title} doneLabel="Done viewing action" onClose={() => setPreview(false)}
      action={<Button label="Edit schedule" variant="tertiary" onPress={() => {
        setPreview(false);
        router.push({ pathname: '/actions/[actionId]/schedule', params: { actionId: action.id } });
      }} />}>
      {task && task.toLowerCase() !== title.toLowerCase() ? <Text style={typography.body}>{task}</Text> : null}
      <View style={styles.schedule}>
        <Text style={typography.caption}>Next occurrence</Text>
        <Text style={typography.card}>{next}</Text>
        {rhythm ? <View style={styles.row}><Text style={typography.secondary}>Repeat</Text><Text style={typography.body}>{rhythm}</Text></View> : null}
        {schedule && schedule.alert !== 'off' ? <View style={styles.row}><Text style={typography.secondary}>Reminder</Text><Text style={typography.body}>{alertLabel(schedule.alert, schedule)}</Text></View> : null}
      </View>
    </EntrySheet> : null}
  </>;
}

const styles = StyleSheet.create({
  schedule: { backgroundColor: theme.colors.background, borderRadius: theme.radius.card,
    padding: theme.spacing.compact, gap: theme.spacing.small },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: theme.spacing.small },
});
