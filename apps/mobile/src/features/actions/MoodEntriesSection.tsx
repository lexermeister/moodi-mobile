import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { EntrySheet } from '@/ui/EntrySheet';
import { typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { loadMoodEntries } from './loadMoodEntries';
import { MoodConversationSummary } from './MoodConversationSummary';
import { hasMoodSummaryContent } from './moodReflectionDomain';
import { useFocusedActionData } from './useFocusedActionData';
import { currentDayKey } from './actionStatus';
import type { RatingEntry } from './actionTypes';
import { confirmedMoodEntries, entryFeeling, entryOffsetLabel, entryTimeLabel } from './moodEntryPresentation';

function Score({ value }: { value: number }) {
  return <Text style={styles.score}>{value}<Text style={styles.scoreOutOf}>/10</Text></Text>;
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return <View style={styles.detailRow}><Text style={styles.detailLabel}>{label}</Text><Text style={styles.detailValue}>{value}</Text></View>;
}

export function MoodEntryDetail({ entry, onClose }: { entry: RatingEntry; onClose: () => void }) {
  const values = entry.values;
  return <EntrySheet title="Mood entry saved" doneLabel="Done viewing mood entry" onClose={onClose}>
    <View style={styles.detailCard}>
      <View style={styles.moodHeader}><View style={styles.moodIcon}><MoodiWave color={theme.colors.accent} width={22} /></View>
        <Text style={styles.moodTitle}>Whole-day mood</Text>
        {values.mood_value !== null ? <Score value={values.mood_value} />
          : values.mood_label ? <Text style={styles.moodLabel}>{values.mood_label}</Text> : null}
      </View>
      <View style={styles.dateRow}><Text style={styles.dateText}>{entryTimeLabel(entry)}</Text>
        <Text style={styles.zoneText}>{entryOffsetLabel(entry)}</Text></View>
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

export function MoodEntriesSection({ refreshKey }: { refreshKey: number }) {
  const { data, loading, error, retry } = useFocusedActionData(loadMoodEntries, refreshKey);
  const [selected, setSelected] = useState<RatingEntry | null>(null);
  const entries = confirmedMoodEntries(data ?? [], currentDayKey());
  const message = error instanceof Error ? error.message : error ? 'Could not load mood entries.' : null;
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={typography.heading}>Mood entries</Text>
    {loading ? <ActivityIndicator accessibilityLabel="Loading mood entries" color={theme.colors.accent} /> : null}
    {message ? <View><Text style={styles.empty}>{message}</Text><Pressable accessibilityRole="button" onPress={retry}><Text style={styles.retry}>Try again</Text></Pressable></View> : null}
    {!loading && !error && !entries.length ? <Text style={styles.empty}>No mood entries recorded today.</Text> : null}
    {entries.map(entry => <Pressable key={entry.id} accessibilityRole="button"
      accessibilityLabel={`Mood entry ${entry.values.mood_value} out of 10, ${entryTimeLabel(entry)}`}
      onPress={() => setSelected(entry)} style={({ pressed }) => [styles.entry, pressed && styles.pressed]}>
      <View style={styles.scoreBadge}><Score value={entry.values.mood_value ?? 0} /></View>
      <View style={styles.entryCopy}><Text style={styles.entryDate}>{entryTimeLabel(entry)}</Text>
        <Text style={styles.entryCaption}>Confirmed{entryFeeling(entry) ? ` · ${entryFeeling(entry)}` : ''}</Text></View>
      <Text style={styles.chevron}>›</Text>
    </Pressable>)}
    {selected ? <MoodEntryDetail entry={selected} onClose={() => setSelected(null)} /> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: theme.spacing.small },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: theme.colors.surface, padding: 8, minHeight: 64 },
  pressed: { opacity: 0.7 }, scoreBadge: { width: 48, height: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EFE9FF' },
  score: { ...theme.type.detail, color: theme.colors.accent }, scoreOutOf: { ...theme.type.caption, fontWeight: '500' },
  entryCopy: { flex: 1, gap: 3 }, entryDate: { fontSize: 13, fontWeight: '700', color: theme.colors.ink },
  entryCaption: { ...typography.caption }, chevron: { fontSize: 24, color: theme.colors.muted, paddingHorizontal: 6 },
  empty: { color: theme.colors.muted, fontSize: 13, lineHeight: 20 }, retry: { color: theme.colors.accent, fontWeight: '700', paddingVertical: 12 },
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
