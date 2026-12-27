import { StyleSheet, Text, View } from 'react-native';
import { EntrySheet } from '@/ui/EntrySheet';
import { typography } from '@/ui/components';
import { Disclosure } from '@/ui/Disclosure';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import type { RatingEntry } from './actionTypes';
import { entryOffsetLabel, entryTimeLabel, moodCheckInView } from './moodEntryPresentation';
import { otherMeasures } from './moodMeasures';

function Score({ value }: { value: number }) {
  return <Text style={styles.score}>{value}<Text style={styles.scoreOutOf}>/10</Text></Text>;
}

function SavedReflection({ label, text }: { label: string; text: string }) {
  return <View style={styles.reflectionRow}>
    <Text accessibilityRole="header" style={typography.card}>{label}</Text>
    <Text selectable style={typography.body}>{text}</Text>
  </View>;
}

export function MoodEntryDetail({ entry, onClose }: { entry: RatingEntry; onClose: () => void }) {
  const values = entry.values;
  const zone = entryOffsetLabel(entry);
  const { summary, note, conversation } = moodCheckInView(entry);
  const others = otherMeasures(values).join(' · ');
  return <EntrySheet title="Mood check-in" doneLabel="Done viewing mood entry" onClose={onClose}>
    <View style={styles.detailCard}>
      <View style={styles.moodHeader}><View style={styles.moodIcon}><MoodiWave color={theme.colors.accent} width={22} /></View>
        <Text style={styles.moodTitle}>Whole-day mood</Text>
        {values.mood_value !== null ? <Score value={values.mood_value} />
          : values.mood_label ? <Text style={styles.moodLabel}>{values.mood_label}</Text> : null}
      </View>
      <View style={styles.dateRow}><Text style={styles.dateText}>{entryTimeLabel(entry)}</Text>
        {zone ? <Text style={styles.quiet}>{zone}</Text> : null}
        {others ? <Text style={styles.quiet}>{others}</Text> : null}</View>
      {summary ? <SavedReflection label="Check-in summary" text={summary} /> : null}
      {note ? <SavedReflection label="Your note for next session" text={note} /> : null}
      {conversation.length ? <View style={styles.conversation}>
        <Disclosure label="View conversation">
          {conversation.map(({ label, text }, index) => <View key={index} style={styles.turn}>
            <Text style={typography.secondary}>{label}</Text>
            <Text selectable style={typography.body}>{text}</Text>
          </View>)}
        </Disclosure>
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
  quiet: typography.caption,
  reflectionRow: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingVertical: theme.spacing.small, gap: theme.spacing.tiny },
  conversation: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: theme.spacing.tiny },
  turn: { gap: theme.spacing.tiny, paddingVertical: theme.spacing.tiny },
});
