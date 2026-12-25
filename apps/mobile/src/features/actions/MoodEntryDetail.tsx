import { StyleSheet, Text, View } from 'react-native';
import { EntrySheet } from '@/ui/EntrySheet';
import { typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { MoodConversationSummary } from './MoodConversationSummary';
import { hasMoodSummaryContent } from './moodReflectionDomain';
import type { RatingEntry } from './actionTypes';
import { entryOffsetLabel, entryTimeLabel } from './moodEntryPresentation';

function Score({ value }: { value: number }) {
  return <Text style={styles.score}>{value}<Text style={styles.scoreOutOf}>/10</Text></Text>;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.detailRow}><Text style={styles.detailLabel}>{label}</Text><Text style={styles.detailValue}>{value}</Text></View>;
}

export function MoodEntryDetail({ entry, onClose }: { entry: RatingEntry; onClose: () => void }) {
  const values = entry.values;
  const zone = entryOffsetLabel(entry);
  return <EntrySheet title="Mood check-in" doneLabel="Done viewing mood entry" onClose={onClose}>
    <View style={styles.detailCard}>
      <View style={styles.moodHeader}><View style={styles.moodIcon}><MoodiWave color={theme.colors.accent} width={22} /></View>
        <Text style={styles.moodTitle}>Whole-day mood</Text>
        {values.mood_value !== null ? <Score value={values.mood_value} />
          : values.mood_label ? <Text style={styles.moodLabel}>{values.mood_label}</Text> : null}
      </View>
      <View style={styles.dateRow}><Text style={styles.dateText}>{entryTimeLabel(entry)}</Text>
        {zone ? <Text style={styles.zoneText}>{zone}</Text> : null}</View>
      {values.energy_value != null ? <DetailRow label="Energy" value={`${values.energy_value} / 10`} /> : null}
      {values.motivation_value != null ? <DetailRow label="Motivation" value={`${values.motivation_value} / 10`} /> : null}
      {values.sleep_quality_value != null ? <DetailRow label="Sleep quality" value={`${values.sleep_quality_value} / 10`} /> : null}
      {values.feeling_intensity != null ? <DetailRow label="Feeling intensity" value={`${values.feeling_intensity} / 10`} /> : null}
      {entry.adaptive || hasMoodSummaryContent(values) ? <MoodConversationSummary
        key={`${entry.id}:${entry.revision}`} entry={entry} /> : null}
      {values.session_note ? <View style={styles.reflectionRow}>
        <Text style={styles.detailLabel}>For your next session</Text>
        <Text selectable style={typography.body}>{values.session_note}</Text>
      </View> : null}
    </View>
  </EntrySheet>;
}

const styles = StyleSheet.create({
  score: { ...theme.type.detail, color: theme.colors.accent }, scoreOutOf: { ...theme.type.caption, fontWeight: '500' },
  detailCard: { gap: theme.spacing.tiny },
  moodHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small, paddingBottom: theme.spacing.small },
  moodIcon: { width: 36, height: 36, borderRadius: theme.radius.small, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.soft },
  moodTitle: { ...typography.card, flex: 1 },
  moodLabel: { ...typography.card, color: theme.colors.accent, flexShrink: 1, textAlign: 'right' },
  dateRow: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingVertical: theme.spacing.small, gap: theme.spacing.tiny },
  dateText: { ...typography.secondary, color: theme.colors.ink, fontWeight: '600' },
  zoneText: typography.caption,
  detailRow: { borderTopWidth: 1, borderTopColor: theme.colors.line, flexDirection: 'row', gap: theme.spacing.compact, paddingVertical: theme.spacing.small },
  reflectionRow: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingVertical: theme.spacing.small, gap: theme.spacing.tiny },
  detailLabel: { ...typography.secondary, flexGrow: 1 },
  detailValue: { ...typography.card, flexShrink: 1 },
});
