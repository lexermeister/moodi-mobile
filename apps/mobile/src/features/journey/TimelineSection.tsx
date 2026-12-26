import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionIcon } from '@/ui/ActionIcon';
import { theme } from '@/ui/theme';
import { useSimulated } from '../demo/demoCycle';
import { outcomeLabels } from '../actions/activityFlowDomain';
import { entryTimeLabel } from '../actions/moodEntryPresentation';
import { todoDueDateLabel } from '../actions/todoDates';
import { todoOutcomeLabels, todoTitle } from '../actions/todoTypes';
import { hasRecordedThought, type JourneyActionEntry } from './completedActionTimeline';
import { actionTimeLabel, journalPreview } from './sessionPresentation';
import { TimelineMarker } from './TimelineMarker';

type TimelineSectionProps = {
  entries: JourneyActionEntry[];
  onSelect: (entry: JourneyActionEntry) => void;
  practiceTitle: (actionId: string) => string;
  earlierPeriod?: string;
  last?: boolean;
};

export function TimelineSection({ entries, earlierPeriod, last, onSelect, practiceTitle }: TimelineSectionProps) {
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
      <ActionRow key={item.id} item={item} previous={entries[index - 1]} onSelect={onSelect} practiceTitle={practiceTitle}
        past={!!earlierPeriod} last={last && index === entries.length - 1} />) : null}
  </>;
}

function ActionRow({ item, previous, onSelect, practiceTitle, past, last }: {
  item: JourneyActionEntry;
  previous?: JourneyActionEntry;
  onSelect: TimelineSectionProps['onSelect'];
  practiceTitle: TimelineSectionProps['practiceTitle'];
  past: boolean;
  last?: boolean;
}) {
  const title = item.kind === 'note' ? 'Note' : item.kind === 'mood' ? 'Mood check-in' : item.kind === 'practice' ? practiceTitle(item.attempt.action_id) :
    item.kind === 'activity' ? item.attempt.selection.label : todoTitle(item.action.title, item.action.settings.exact_task);
  const result = item.kind === 'activity' || item.kind === 'practice' ? item.attempt.outcome : null;
  const todo = item.kind === 'todo' ? item.reports?.at(-1) : undefined;
  const todoDate = item.kind === 'todo' ? todo?.relevant_date ?? item.occurrenceDate : undefined;
  const outcome = item.kind === 'todo' ? todoOutcomeLabels[todo?.outcome ?? 'completed'] : result && outcomeLabels[result];
  const dateLabel = todoDate ? todoDueDateLabel(todoDate) : actionTimeLabel(item, previous);
  const preview = journalPreview(item, title);
  const simulated = useSimulated()(item.kind === 'mood' ? item.entry.id : item.kind === 'practice' ? item.attempt.id : todo?.id);
  const label = item.kind === 'note' ? `${title}, ${actionTimeLabel(item)}${item.note.for_session ? ', to bring up next session' : ''}` : item.kind === 'mood'
    ? `${title}, ${item.entry.values.mood_value} out of 10, ${entryTimeLabel(item.entry)}${hasRecordedThought(item) ? ', saved note' : ''}`
    : `${item.kind === 'todo' ? 'To-do, ' : ''}${title}, ${outcome ? outcome + ', ' : ''}${todoDate ? dateLabel : new Date(item.occurredAt).toLocaleString()}`;

  return <Pressable accessibilityRole="button" accessibilityLabel={[label, simulated && 'simulated', preview].filter(Boolean).join(', ')}
    accessibilityHint="Opens the full entry"
    onPress={() => onSelect(item)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
    <TimelineMarker past={past} last={last}><ActionIcon kind={item.kind} round /></TimelineMarker>
    <View style={styles.copy}>
      <View style={styles.header}>
        <View style={styles.heading}>
          <Text style={styles.name}>{title}</Text>
          {item.kind === 'mood' ? <Text style={styles.score}>{item.entry.values.mood_value}<Text style={styles.outOf}>/10</Text></Text> : null}
        </View>
        <Text style={styles.date}>{dateLabel}{item.kind === 'note' && item.note.for_session ? ' · Next session' : ''}
          {outcome && (item.kind === 'todo' || result !== 'completed') ? ` · ${outcome}` : ''}
          {simulated ? ' · Simulated' : ''}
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
