import { loadRecordedActions } from '../actions/loadRecordedActions';
import { PracticeAttemptDetail } from './PracticeAttemptDetail';
import { useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Page, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { useState } from 'react';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { MoodEntryDetail } from '../actions/MoodEntriesSection';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { ActivityAttemptDetail } from './ActivityAttemptDetail';
import { JourneySessionCard } from './JourneySessionCard';
import { completedActionTimeline, type JourneyActionEntry } from './completedActionTimeline';
import { TimelineMarker } from './TimelineMarker';
import { TimelineSection } from './TimelineSection';
import { sessionDate, sessionDateLabel, sessionStatus, sortedSessions } from './sessionPresentation';
import { UpcomingSession } from './UpcomingSession';
import { useSessionReviewStatus } from './useSessionReviewStatus';

export function JourneyScreen() {
  const library = useSharedRecordingLibrary();
  const { entryVersion, openPracticeCheckIn, openTodoAction } = useMoodiPanel();
  const router = useRouter();
  const [selected, setSelected] = useState<Exclude<JourneyActionEntry, { kind: 'todo' }> | null>(null);
  const { data, error, loading: actionsLoading, settled, retry } = useFocusedActionData(loadRecordedActions, entryVersion);
  const actionsError = error || data?.incomplete;
  const showHistoryFeedback = library.isLoading || actionsLoading || actionsError || library.error;
  const historyComplete = settled && !showHistoryFeedback;
  const sessions = sortedSessions(library.recordings);
  const { needsReview, error: reviewError } = useSessionReviewStatus(sessions[0]);
  const groups = completedActionTimeline(sessions, data?.entries ?? [], data?.activityAttempts ?? [],
    data?.practiceAttempts ?? [], data?.actions.filter(action => action.type === 'todo') ?? []);
  const beforeFirst = groups[sessions.length];
  const hasHistory = sessions.length > 0 || beforeFirst.length > 0;
  const shortDate = (index: number) => sessionDate(sessions[index]).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  function selectAction(item: JourneyActionEntry) {
    if (item.kind === 'todo') openTodoAction(item.action);
    else setSelected(item);
  }
  return <Page>
    <Text style={typography.title}>Journey</Text>
    <View>
      <UpcomingSession last={!hasHistory} onPrepare={() => router.push('/journey/pre-session-insights')} />
      {showHistoryFeedback ? <View style={styles.feedbackRow}>
        {hasHistory ? <TimelineMarker /> : null}
        <View style={styles.historyFeedback}>
          {library.isLoading ? <ActivityIndicator accessibilityLabel="Loading sessions" color={theme.colors.accent} /> : null}
          {actionsLoading ? <ActivityIndicator accessibilityLabel="Loading recorded actions" color={theme.colors.accent} /> : null}
          {actionsError ? <Card>
            <Text style={typography.error}>Some recorded actions could not be loaded. Try again to see the full history.</Text>
            <Button secondary label="Retry recorded actions" onPress={retry} />
          </Card> : null}
          {library.error ? <Text accessibilityLiveRegion="polite" style={typography.error}>{library.error}</Text> : null}
        </View>
      </View> : null}
      {sessions.map((recording, index) => {
        const latest = index === 0;
        const date = sessionDate(recording);
        const time = new Date(recording.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
        const status = latest && reviewError ? 'Review status unavailable' :
          latest && needsReview === true ? 'Needs review' :
          latest && needsReview === null ? 'Checking review status' : sessionStatus(recording);
        return <View key={recording.id}>
          {latest && historyComplete && !groups[index].length ? <View style={styles.feedbackRow}>
            <TimelineMarker />
            <Text style={styles.emptyActions}>No completed actions recorded&nbsp;yet</Text>
          </View> : null}
          <TimelineSection entries={groups[index]} onSelect={selectAction}
            earlierPeriod={latest ? undefined : `${shortDate(index)} – ${shortDate(index - 1)}`} />
          <JourneySessionCard
            variant={latest ? 'recent' : 'past'} last={index === sessions.length - 1 && !beforeFirst.length}
            title={latest ? 'Last session' : 'Past session'}
            subtitle={`${sessionDateLabel(date)} · ${time}`}
            status={['Processing', 'Needs retry', 'Needs review', 'Checking review status', 'Review status unavailable'].includes(status) ? status : undefined}
            accessibilityLabel={`${latest ? 'Last session' : 'Past session'}, ${date.toLocaleDateString(undefined, { dateStyle: 'long' })}, ${time}, ${status}`}
            onPress={() => router.push({ pathname: '/session/[id]', params: { id: recording.id } })}
          />
        </View>;
      })}
      <TimelineSection entries={beforeFirst} onSelect={selectAction} last
        earlierPeriod={sessions.length ? `Before ${shortDate(sessions.length - 1)}` : undefined} />
    </View>
    {historyComplete && !hasHistory ? <Card>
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
  feedbackRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  historyFeedback: { flex: 1, paddingVertical: 10, gap: 10 },
  emptyActions: { flex: 1, paddingVertical: 18, fontSize: 14, lineHeight: 21, color: theme.colors.muted },
});
