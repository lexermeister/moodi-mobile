import { StyleSheet, Text, View } from 'react-native';
import { EntrySheet } from '@/ui/EntrySheet';
import { typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { todoDueDateLabel } from '../actions/todoDates';
import { todoOutcomeLabels, todoTitle } from '../actions/todoTypes';
import type { JourneyActionEntry } from './completedActionTimeline';
import { actionTimeLabel } from './sessionPresentation';
import { calendarDateValue } from './upcomingSessionDateTime';

export function TodoOutcomeDetail({ item, onClose }: {
  item: Extract<JourneyActionEntry, { kind: 'todo' }>;
  onClose: () => void;
}) {
  const { action } = item;
  const title = todoTitle(action.title, action.settings.exact_task);
  const reports = item.reports?.slice().reverse();
  const latest = reports?.[0];
  const date = latest?.relevant_date ?? item.occurrenceDate;
  return <EntrySheet title={title} doneLabel="Done viewing to-do outcome" onClose={onClose}>
    <Text style={typography.secondary}>Recorded {actionTimeLabel(item)}</Text>
    {date && date !== calendarDateValue(new Date(item.occurredAt)) ?
      <Text style={typography.caption}>For {todoDueDateLabel(date)}</Text> : null}
    <Text style={typography.heading}>{todoOutcomeLabels[latest?.outcome ?? 'completed']}</Text>
    {latest?.note ? <Text style={typography.body} selectable>{latest.note}</Text> : null}
    {reports && reports.length > 1 ? <View style={styles.history}>
      <Text style={typography.heading}>Earlier updates</Text>
      {reports.slice(1).map(report => <View key={report.id} style={styles.report}>
        <Text style={typography.secondary}>{todoOutcomeLabels[report.outcome]} · {todoDueDateLabel(report.relevant_date)}</Text>
        {report.note ? <Text style={typography.body} selectable>{report.note}</Text> : null}
      </View>)}
    </View> : null}
    {action.settings.exact_task.trim() !== title ? <View style={styles.history}>
      <Text style={typography.secondary}>From your plan</Text>
      <Text style={typography.secondary}>{action.settings.exact_task}</Text>
    </View> : null}
  </EntrySheet>;
}

const styles = StyleSheet.create({
  history: { gap: theme.spacing.small, borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: theme.spacing.compact },
  report: { gap: theme.spacing.tiny },
});
