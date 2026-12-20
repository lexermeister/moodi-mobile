import { useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MoodiWave } from '@/ui/MoodiWave';
import { PracticeIcon } from '@/ui/PracticeIcon';
import { theme } from '@/ui/theme';
import { outcomeLabels } from '../actions/activityFlowDomain';
import { entryTimeLabel } from '../actions/moodEntryPresentation';
import { todoTitle } from '../actions/todoTypes';
import { hasRecordedThought, type JourneyActionEntry } from './completedActionTimeline';
import { actionTimeLabel, journalPreview } from './sessionPresentation';
import { TimelineMarker } from './TimelineMarker';

type TimelineSectionProps = {
  entries: JourneyActionEntry[];
  onSelect: (entry: JourneyActionEntry) => void;
  earlierPeriod?: string;
  last?: boolean;
};

export function TimelineSection({ entries, earlierPeriod, last, onSelect }: TimelineSectionProps) {
  const [expanded, setExpanded] = useState(false);
  if (!entries.length) return null;

  return <>
    {earlierPeriod ? <Pressable accessibilityRole="button" aria-expanded={expanded}
      accessibilityLabel={`Earlier activity, ${earlierPeriod}`} onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => [styles.row, styles.disclosure, pressed && styles.pressed]}>
      <TimelineMarker past last={last && !expanded}>
        <View style={styles.toggle}>
          <Text style={[styles.arrow, expanded && styles.expanded]}>›</Text>
        </View>
      </TimelineMarker>
      <Text style={styles.toggleText}>Earlier activity</Text>
    </Pressable> : null}
    {!earlierPeriod || expanded ? entries.map((item, index) =>
      <ActionRow key={item.id} item={item} previous={entries[index - 1]} onSelect={onSelect}
        past={!!earlierPeriod} last={last && index === entries.length - 1} />) : null}
  </>;
}

function ActionIcon({ kind }: { kind: JourneyActionEntry['kind'] }) {
  if (kind === 'practice') return <View style={styles.icon}><PracticeIcon /></View>;
  if (kind === 'activity') return <View style={[styles.icon, styles.activityIcon]}>
    <SymbolView name={{ ios: 'heart', android: 'favorite', web: 'favorite' }} size={18} tintColor={theme.colors.activity} />
  </View>;
  return <View style={styles.icon}>
    {kind === 'mood' ? <MoodiWave color={theme.colors.accent} width={18} /> :
      <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={18} tintColor={theme.colors.accent} />}
  </View>;
}

function ActionRow({ item, previous, onSelect, past, last }: {
  item: JourneyActionEntry;
  previous?: JourneyActionEntry;
  onSelect: TimelineSectionProps['onSelect'];
  past: boolean;
  last?: boolean;
}) {
  const title = item.kind === 'mood' ? 'Mood check-in' : item.kind === 'practice' ? 'Breathing practice' :
    item.kind === 'activity' ? item.attempt.selection.label : todoTitle(item.action.title, item.action.settings.exact_task);
  const result = item.kind === 'activity' || item.kind === 'practice' ? item.attempt.outcome : null;
  const outcome = result && outcomeLabels[result];
  const preview = journalPreview(item, title);
  const label = item.kind === 'mood'
    ? `${title}, ${item.entry.values.mood_value} out of 10, ${entryTimeLabel(item.entry)}${hasRecordedThought(item) ? ', saved note' : ''}`
    : `${item.kind === 'todo' ? 'Completed to-do, ' : ''}${title}, ${outcome ? outcome + ', ' : ''}${new Date(item.occurredAt).toLocaleString()}`;

  return <Pressable accessibilityRole="button" accessibilityLabel={preview ? `${label}, ${preview}` : label}
    accessibilityHint="Opens the full entry"
    onPress={() => onSelect(item)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
    <TimelineMarker past={past} last={last}><ActionIcon kind={item.kind} /></TimelineMarker>
    <View style={styles.copy}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text style={styles.name}>{title}</Text>
          {item.kind === 'mood' ? <Text style={styles.score}>{item.entry.values.mood_value}<Text style={styles.outOf}>/10</Text></Text> : null}
        </View>
        <Text style={styles.date}>{actionTimeLabel(item, previous)}
          {outcome && result !== 'completed' ? ` · ${outcome}` : ''}
        </Text>
      </View>
      {preview ? <Text numberOfLines={1} ellipsizeMode="tail" style={styles.preview}>{preview}</Text> : null}
    </View>
    <Text aria-hidden style={styles.detailArrow}>›</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact, minHeight: 64 },
  pressed: { opacity: 0.6 },
  icon: { width: 30, height: 30, borderRadius: 15, overflow: 'hidden', alignItems: 'center',
    justifyContent: 'center', backgroundColor: '#EDE7FF' },
  activityIcon: { backgroundColor: theme.colors.activitySurface },
  copy: { flex: 1, minWidth: 0, gap: theme.spacing.tiny, paddingVertical: theme.spacing.small },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    flexWrap: 'wrap', columnGap: 12, rowGap: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 6, maxWidth: '100%' },
  name: { flexShrink: 1, color: theme.colors.ink, ...theme.type.label },
  date: { ...theme.type.caption, color: theme.colors.muted },
  score: { color: theme.colors.muted, ...theme.type.label },
  outOf: { fontSize: 14, fontWeight: '500' },
  preview: { ...theme.type.secondary, color: theme.colors.muted },
  detailArrow: { fontSize: 20, lineHeight: 22, color: theme.colors.muted, marginRight: theme.spacing.tiny },
  disclosure: { minHeight: 48 },
  toggle: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.colors.soft },
  arrow: { fontSize: 20, lineHeight: 22, color: theme.colors.accent },
  expanded: { transform: [{ rotate: '90deg' }] },
  toggleText: { ...theme.type.secondary, fontWeight: '600', color: theme.colors.accent },
});
