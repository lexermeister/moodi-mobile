import { StyleSheet, Text, View } from 'react-native';
import { EntrySheet } from '@/ui/EntrySheet';
import { typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import type { ActivityAttempt } from '../actions/activityTypes';
import { outcomeLabels } from '../actions/activityFlowDomain';

function DetailRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.row}><Text style={styles.label}>{label}</Text>
    <Text style={styles.value}>{value}</Text></View>;
}

export function ActivityAttemptDetail({ attempt, occurredAt, onClose }: {
  attempt: ActivityAttempt; occurredAt: string; onClose: () => void;
}) {
  const howItWent = attempt.how_it_went_summary?.trim() || attempt.how_it_went?.trim();
  return <EntrySheet title="Activity check-in" doneLabel="Done viewing activity check-in" onClose={onClose}>
    <Text style={typography.secondary}>{new Date(occurredAt).toLocaleString(undefined,
      { dateStyle: 'medium', timeStyle: 'short' })}</Text>
    <DetailRow label="Activity" value={attempt.selection.label} />
    <DetailRow label="Outcome" value={attempt.outcome ? outcomeLabels[attempt.outcome] : 'Not reported'} />
    {attempt.planned_minutes !== null ? <DetailRow label="Planned time" value={`${attempt.planned_minutes} min`} /> : null}
    {attempt.actual_minutes !== null ? <DetailRow label="Time spent" value={`${attempt.actual_minutes} min`} /> : null}
    {howItWent ? <DetailRow label="How it went" value={howItWent} /> : null}
    {attempt.feelings_after?.trim() ? <DetailRow label="Felt afterward" value={attempt.feelings_after.trim()} /> : null}
  </EntrySheet>;
}

const styles = StyleSheet.create({
  row: { gap: theme.spacing.tiny, borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: theme.spacing.compact },
  label: typography.secondary,
  value: typography.body,
});
