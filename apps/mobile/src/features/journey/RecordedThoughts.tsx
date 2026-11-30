import { Pressable, StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { moodNoteDateLabel } from '../actions/moodEntryPresentation';
import type { JourneyMoodEntry } from './completedActionTimeline';
import { TimelineSection } from './TimelineSection';

export function RecordedThoughts({ period, thoughts, onSelect, initiallyOpen }: {
  period: string;
  thoughts: JourneyMoodEntry[];
  onSelect: (thought: JourneyMoodEntry) => void;
  initiallyOpen?: boolean;
}) {
  if (!thoughts.length) return null;

  return <TimelineSection title="Recorded thoughts" period={period} count={thoughts.length} initiallyOpen={initiallyOpen}>
    {thoughts.map(thought => <Pressable
      key={thought.id}
      accessibilityRole="button"
      onPress={() => onSelect(thought)}
      style={({ pressed }) => [styles.note, pressed && styles.pressed]}>
      <View style={styles.copy}>
        <Text style={styles.date}>{moodNoteDateLabel(thought.entry)}</Text>
        <Text numberOfLines={2} style={styles.preview}>{thought.entry.values.session_note?.trim()}</Text>
      </View>
      <Text accessible={false} style={styles.chevron}>›</Text>
    </Pressable>)}
  </TimelineSection>;
}

const styles = StyleSheet.create({
  note: { marginLeft: 18, marginTop: 4, minHeight: 54, paddingHorizontal: 12, paddingVertical: 9,
    flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: theme.colors.soft,
    borderWidth: 1, borderColor: theme.colors.line, borderRadius: 11 },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  date: { color: theme.colors.muted, fontSize: 12, lineHeight: 17 },
  preview: { color: theme.colors.ink, fontSize: 14, lineHeight: 20 },
  chevron: { color: theme.colors.accent, fontSize: 22, lineHeight: 24 },
  pressed: { opacity: 0.6 },
});
