import { loadRecordedActions } from '../actions/loadRecordedActions';
import { practiceEntryTitle } from '../actions/practiceFlowDomain';
import { isPracticeAction } from '../actions/practiceTypes';
import { PracticeAttemptDetail } from './PracticeAttemptDetail';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { Button, Card, Page, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { useState } from 'react';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { MoodEntryDetail } from '../actions/MoodEntryDetail';
import { isPrivateSession, workspacesEnabled } from '../demo/workspaceSession';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { currentSavedSummary } from '../recordings/sessionInsightsReviewTypes';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { ActivityAttemptDetail } from './ActivityAttemptDetail';
import { JourneySessionCard } from './JourneySessionCard';
import { completedActionTimeline, type JourneyActionEntry } from './completedActionTimeline';
import { TimelineMarker } from './TimelineMarker';
import { TimelineSection } from './TimelineSection';
import { activeSessionActionCounts, sessionDate, sessionDateLabel, sortedSessions } from './sessionPresentation';
import { sessionStage } from './sessionStage';
import { UpcomingSession } from './UpcomingSession';
import { useSessionReviewStatus } from './useSessionReviewStatus';
import { useTherapistReview } from './useTherapistReview';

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
  const actionCounts = activeSessionActionCounts(sessions, settled && !error ? data?.actions ?? [] : []);
  const groups = completedActionTimeline(sessions, data?.entries ?? [], data?.activityAttempts ?? [],
    data?.practiceAttempts ?? [], data?.actions.filter(action => action.type === 'todo') ?? []);
  const practices = new Map(data?.actions.filter(isPracticeAction).map(action => [action.id, action.settings]));
  const practiceTitle = (actionId: string) => practiceEntryTitle(practices.get(actionId));
  const beforeFirst = groups[sessions.length];
  const hasHistory = sessions.length > 0 || beforeFirst.length > 0;
  const shortDate = (index: number) => sessionDate(sessions[index]).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  function selectAction(item: JourneyActionEntry) {
    if (item.kind === 'todo') openTodoAction(item.action, item.occurrenceDate);
    else setSelected(item);
  }
  return <Page title="Journey">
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
        const count = recording.backendRecordingId ? actionCounts.get(recording.backendRecordingId) : undefined;
        return <View key={recording.id}>
          {latest && historyComplete && !groups[index].length ? <View style={styles.feedbackRow}>
            <TimelineMarker />
            <Text style={styles.emptyActions}>No completed actions recorded&nbsp;yet</Text>
          </View> : null}
          <TimelineSection entries={groups[index]} onSelect={selectAction} practiceTitle={practiceTitle}
            earlierPeriod={latest ? undefined : `${shortDate(index)} – ${shortDate(index - 1)}`} />
          <ReviewedJourneySession recording={recording} latest={latest} count={count}
            last={index === sessions.length - 1 && !beforeFirst.length}
            onPress={() => router.push({ pathname: '/session/[id]', params: { id: recording.id } })} />
        </View>;
      })}
      <TimelineSection entries={beforeFirst} onSelect={selectAction} practiceTitle={practiceTitle} last
        earlierPeriod={sessions.length ? `Before ${shortDate(sessions.length - 1)}` : undefined} />
    </View>
    {historyComplete && !hasHistory ? <Card>
      <Text style={typography.heading}>Your journey starts here</Text>
      <Text style={typography.body}>Use the Moodi button to record a session. Saved sessions appear here.</Text>
    </Card> : null}
    {selected?.kind === 'mood' ? <MoodEntryDetail entry={selected.entry} onClose={() => setSelected(null)} /> : null}
    {selected?.kind === 'practice' ? <PracticeAttemptDetail attempt={selected.attempt} title={practiceTitle(selected.attempt.action_id)}
      onClose={() => setSelected(null)} onEdit={() => {
        openPracticeCheckIn(selected.attempt.action_id, selected.attempt.id); setSelected(null);
      }} /> : null}
    {selected?.kind === 'activity' ? <ActivityAttemptDetail attempt={selected.attempt}
      occurredAt={selected.occurredAt} onClose={() => setSelected(null)} /> : null}
  </Page>;
}
function ReviewedJourneySession({ recording, latest, last, count, onPress }: {
  recording: RecordingMetadata; latest: boolean; last: boolean; count?: number; onPress: () => void;
}) {
  const date = sessionDate(recording);
  const time = new Date(recording.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const title = latest ? 'Last session' : 'Past session';
  const summary = currentSavedSummary(recording);
  const recordingId = Platform.OS === 'web' && workspacesEnabled() && !isPrivateSession() &&
    recording.demoCase && summary?.status === 'reviewed' ? recording.backendRecordingId : undefined;
  const therapist = useTherapistReview(recordingId, [summary?.draft_id, summary?.revision].join(':'));
  const { needsReview } = useSessionReviewStatus(therapist.review ? undefined : recording);
  const stage = sessionStage(recording, { review: therapist.review, needsReview });
  const actions = count ? `${count} active ${count === 1 ? 'action' : 'actions'}` : undefined;
  const description = [title, date.toLocaleDateString(undefined, { dateStyle: 'long' }), time, stage.label, actions];
  return <JourneySessionCard variant={latest ? 'recent' : 'past'} last={last} title={title}
    subtitle={`${sessionDateLabel(date)} · ${time}`} stage={stage} metadata={actions}
    accessibilityLabel={description.filter(Boolean).join(', ')} onPress={onPress} />;
}

const styles = StyleSheet.create({
  feedbackRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  historyFeedback: { flex: 1, paddingVertical: 10, gap: 10 },
  emptyActions: { flex: 1, paddingVertical: theme.spacing.medium, ...typography.secondary },
});
