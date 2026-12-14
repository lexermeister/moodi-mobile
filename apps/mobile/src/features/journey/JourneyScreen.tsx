import { loadRecordedActions } from '../actions/loadRecordedActions';
import { PracticeIcon } from '@/ui/PracticeIcon';
import { PracticeAttemptDetail } from './PracticeAttemptDetail';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Page, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { useState } from 'react';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { outcomeLabels } from '../actions/activityFlowDomain';
import { MoodEntryDetail } from '../actions/MoodEntriesSection';
import { entryTimeLabel } from '../actions/moodEntryPresentation';
import { todoTitle } from '../actions/todoTypes';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { ActivityAttemptDetail } from './ActivityAttemptDetail';
import { JourneySessionCard } from './JourneySessionCard';
import { completedActionTimeline, recordedThoughtsInPeriod, type JourneyActionEntry } from './completedActionTimeline';
import { RecordedThoughts } from './RecordedThoughts';
import { TimelineSection } from './TimelineSection';
import { sessionDate, sessionDateLabel, sessionStatus, sortedSessions } from './sessionPresentation';
import { UpcomingSession } from './UpcomingSession';
import { useSessionReviewStatus } from './useSessionReviewStatus';

type TimelinePeriodProps = {
  period: string;
  entries: JourneyActionEntry[];
  onSelect: (entry: JourneyActionEntry) => void;
  initiallyOpen?: boolean;
};

function TimelinePeriod(props: TimelinePeriodProps) {
  return <>
    <RecordedThoughts period={props.period} initiallyOpen={props.initiallyOpen}
      thoughts={recordedThoughtsInPeriod(props.entries)} onSelect={props.onSelect} />
    <RecordedActions {...props} />
  </>;
}

function RecordedActions({ period, entries, onSelect, initiallyOpen = false }: TimelinePeriodProps) {
  return <TimelineSection title="Recorded actions" period={period} count={entries.length} initiallyOpen={initiallyOpen}>
    {entries.length ? entries.map(item => item.kind === 'todo' ? <RecordedTodoRow key={item.id} item={item} onSelect={onSelect} />
      : item.kind === 'mood' ? <Pressable key={item.id} accessibilityRole="button"
      accessibilityLabel={`Mood check-in, ${item.entry.values.mood_value} out of 10, ${entryTimeLabel(item.entry)}`}
      onPress={() => onSelect(item)} style={({ pressed }) => [styles.actionRow, pressed && { opacity: 0.6 }]}>
      <View style={styles.moodIcon}><MoodiWave color={theme.colors.accent} width={20} /></View>
      <View style={styles.copy}><Text style={styles.actionName}>Mood check-in</Text>
        <Text style={styles.period}>{entryTimeLabel(item.entry)}</Text></View>
      <Text style={styles.actionScore}>{item.entry.values.mood_value}<Text style={styles.actionOutOf}>/10</Text></Text>
    </Pressable> : <Pressable key={item.id} accessibilityRole="button"
      accessibilityLabel={`${item.kind === 'practice' ? 'Relaxation / breathing practice' : 'Do an enjoyable activity'}, ${outcomeLabels[item.attempt.outcome!]}, ${new Date(item.occurredAt).toLocaleString()}`}
      onPress={() => onSelect(item)} style={({ pressed }) => [styles.actionRow, pressed && { opacity: 0.6 }]}>
      {item.kind === 'practice' ? <PracticeIcon /> : <View style={styles.activityIcon}><SymbolView name={{ ios: 'heart', android: 'favorite', web: 'favorite' }}
        size={22} tintColor="#7B4D73" /></View>}
      <View style={styles.copy}><Text style={styles.actionName}>{item.kind === 'practice' ? 'Relaxation / breathing practice' : 'Do an enjoyable activity'}</Text>
        <Text style={styles.period}>{new Date(item.occurredAt).toLocaleString(undefined, {
          month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
        })}</Text></View>
    </Pressable>) : <Text style={styles.emptyActions}>No recorded actions in this period.</Text>}
  </TimelineSection>;
}

function RecordedTodoRow({ item, onSelect }: {
  item: Extract<JourneyActionEntry, { kind: 'todo' }>;
  onSelect: TimelinePeriodProps['onSelect'];
}) {
  const title = todoTitle(item.action.title, item.action.settings.exact_task);
  const date = new Date(item.occurredAt).toLocaleString(undefined, {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  });
  return <Pressable accessibilityRole="button" accessibilityLabel={`Completed to-do, ${title}, ${date}`}
    onPress={() => onSelect(item)} style={({ pressed }) => [styles.actionRow, pressed && { opacity: 0.6 }]}>
    <View style={styles.moodIcon}><SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }}
      size={20} tintColor={theme.colors.accent} /></View>
    <View style={styles.copy}><Text style={styles.actionName}>{title}</Text>
      <Text style={styles.period}>Completed · {date}</Text></View>
  </Pressable>;
}

export function JourneyScreen() {
  const library = useSharedRecordingLibrary();
  const { entryVersion, openPracticeCheckIn, openTodoAction } = useMoodiPanel();
  const router = useRouter();
  const [selected, setSelected] = useState<Exclude<JourneyActionEntry, { kind: 'todo' }> | null>(null);
  const { data, error, loading: actionsLoading, retry } = useFocusedActionData(loadRecordedActions, entryVersion);
  const actionsError = error || data?.incomplete;
  const showHistoryFeedback = library.isLoading || actionsLoading || actionsError || library.error;
  const sessions = sortedSessions(library.recordings);
  const { needsReview, error: reviewError } = useSessionReviewStatus(sessions[0]);
  const groups = completedActionTimeline(sessions, data?.entries ?? [], data?.activityAttempts ?? [],
    data?.practiceAttempts ?? [], data?.actions.filter(action => action.type === 'todo') ?? []);
  const shortDate = (index: number) => sessionDate(sessions[index]).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  function selectAction(item: JourneyActionEntry) {
    if (item.kind === 'todo') openTodoAction(item.action);
    else setSelected(item);
  }
  return <Page>
    <Text style={typography.title}>Journey</Text>
    <View style={[styles.timeline, !sessions.length && styles.timelineWithoutHistory]}>
      <UpcomingSession onPrepare={() => router.push('/journey/pre-session-insights')} />
      {showHistoryFeedback ? <View style={styles.historyFeedback}>
        {library.isLoading ? <ActivityIndicator accessibilityLabel="Loading sessions" color={theme.colors.accent} /> : null}
        {actionsLoading ? <ActivityIndicator accessibilityLabel="Loading recorded actions" color={theme.colors.accent} /> : null}
        {actionsError ? <Card>
          <Text style={typography.error}>Some recorded actions could not be loaded. Try again to see the full history.</Text>
          <Button secondary label="Retry recorded actions" onPress={retry} />
        </Card> : null}
        {library.error ? <Text accessibilityLiveRegion="polite" style={typography.error}>{library.error}</Text> : null}
      </View> : null}
      {sessions.map((recording, index) => {
        const date = sessionDate(recording);
        const status = index === 0 && reviewError ? 'Review status unavailable' :
          index === 0 && needsReview === true ? 'Needs review' :
          index === 0 && needsReview === null ? 'Checking review status' : sessionStatus(recording);
        return <View key={recording.id}>
          {data && (!data.incomplete || groups[index].length > 0) ? <TimelinePeriod
            initiallyOpen={index === 0}
            period={index === 0 ? `Since ${shortDate(0)}` : `${shortDate(index)} – ${shortDate(index - 1)}`}
            entries={groups[index]} onSelect={selectAction}
          /> : null}
          <JourneySessionCard
            variant={index === 0 ? 'recent' : 'past'}
            title={sessionDateLabel(date)}
            label={index === 0 ? 'Most recent session' : 'Past session'}
            time={new Date(recording.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
            status={['Processing', 'Needs retry', 'Needs review', 'Checking review status', 'Review status unavailable'].includes(status) ? status : undefined}
            accessibilityLabel={`${date.toLocaleDateString(undefined, { dateStyle: 'long' })}, ${status}`}
            onPress={() => router.push({ pathname: '/session/[id]', params: { id: recording.id } })}
          />
        </View>;
      })}
      {!actionsLoading && groups[sessions.length].length ? <TimelinePeriod
        period={sessions.length ? `Before ${shortDate(sessions.length - 1)}` : 'Your action history'}
        entries={groups[sessions.length]} onSelect={selectAction} initiallyOpen={!sessions.length}
      /> : null}
    </View>
    {!library.isLoading && !actionsLoading && !actionsError && !sessions.length && !groups[0].length ? <Card>
      <Text style={typography.heading}>Your journey starts here</Text>
      <Text style={typography.body}>Use the Moodi button to record a session. Saved sessions appear here.</Text>
    </Card> : null}
    {selected?.kind === 'mood' ? <MoodEntryDetail entry={selected.entry} onClose={() => setSelected(null)} /> : null}
    {selected?.kind === 'practice' ? <PracticeAttemptDetail attempt={selected.attempt}
      onClose={() => setSelected(null)} onEdit={() => {
        openPracticeCheckIn(selected.attempt.action_id, selected.attempt.id); setSelected(null);
      }} /> : null}
    {selected?.kind === 'activity' ? <ActivityAttemptDetail attempt={selected.attempt}
      occurredAt={selected.occurredAt} onClose={() => setSelected(null)} /> : null}
  </Page>;
}
const styles = StyleSheet.create({
  timeline: { marginLeft: 6, borderLeftWidth: 1, borderLeftColor: theme.colors.line },
  timelineWithoutHistory: { borderLeftColor: 'transparent' },
  historyFeedback: { marginLeft: 12, paddingVertical: 10, gap: 10 },
  copy: { flex: 1, gap: 3 },
  period: { fontSize: 12, color: theme.colors.muted },
  emptyActions: { marginLeft: 20, paddingVertical: 6, fontSize: 13, lineHeight: 20, color: theme.colors.muted },
  actionRow: { marginLeft: 18, marginTop: 4, padding: 8, borderRadius: 11, borderWidth: 1, borderColor: theme.colors.line, backgroundColor: '#F8F7FB', flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 46 },
  moodIcon: { width: 30, height: 30, borderRadius: 8, backgroundColor: '#EDE7FF', alignItems: 'center', justifyContent: 'center' },
  activityIcon: { width: 34, height: 34, borderRadius: 9, backgroundColor: '#F6E9F1', alignItems: 'center', justifyContent: 'center' },
  actionName: { color: theme.colors.ink, fontSize: 13, fontWeight: '700' },
  actionScore: { color: theme.colors.accent, fontSize: 14, fontWeight: '800' }, actionOutOf: { fontSize: 11, fontWeight: '500' },
});
