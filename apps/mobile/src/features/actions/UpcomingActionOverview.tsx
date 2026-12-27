import { StyleSheet, Text, View } from 'react-native';
import { EntrySheet } from '@/ui/EntrySheet';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { actionTitle } from './actionPresentation';
import { alertLabel, scheduleSummary } from './actionSchedule';
import { foreignScheduleZoneLabel } from './scheduleFormatting';
import { repeatLabel } from './repeatSchedule';
import { type NextRow } from './homeRows';

export function nextActionSubtitle({ action, day }: NextRow) {
  const schedule = action.schedule;
  return schedule && [scheduleSummary({ ...schedule, date: day, repeat: null, alert: 'off' }),
    foreignScheduleZoneLabel(schedule.time_zone)].filter(Boolean).join(' · ');
}

/** Shared read-only view of a future occurrence. Neither entry point can log it today. */
export function UpcomingActionOverview({ row, onClose, onEdit }: { row: NextRow; onClose: () => void; onEdit: () => void }) {
  const { action } = row;
  const title = actionTitle(action);
  const schedule = action.schedule;
  const next = nextActionSubtitle(row);
  const task = action.settings.exact_task.trim();
  const rhythm = schedule && repeatLabel(schedule);
  return <EntrySheet title={title} doneLabel="Done viewing action" onClose={onClose}
    action={<Button label="Edit schedule" variant="tertiary" onPress={onEdit} />}>
      {task && task.toLowerCase() !== title.toLowerCase() ? <Text style={typography.body}>{task}</Text> : null}
      <View style={styles.schedule}>
        <Text style={typography.caption}>Next occurrence</Text>
        <Text style={typography.card}>{next}</Text>
        {rhythm ? <View style={styles.row}><Text style={typography.secondary}>Repeat</Text><Text style={typography.body}>{rhythm}</Text></View> : null}
        {schedule && schedule.alert !== 'off' ? <View style={styles.row}><Text style={typography.secondary}>Reminder</Text><Text style={typography.body}>{alertLabel(schedule.alert, schedule)}</Text></View> : null}
      </View>
  </EntrySheet>;
}

const styles = StyleSheet.create({
  schedule: { backgroundColor: theme.colors.background, borderRadius: theme.radius.card,
    padding: theme.spacing.compact, gap: theme.spacing.small },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: theme.spacing.small },
});
