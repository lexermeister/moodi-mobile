import { practiceEntryTitle } from '../actions/practiceFlowDomain';
import { isPracticeAction } from '../actions/practiceTypes';
import { PracticeAttemptDetail } from './PracticeAttemptDetail';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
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
import { JourneyNoteDetail } from './JourneyNoteDetail';
import { loadJourney } from './loadJourney';
import { completedActionTimeline, type JourneyActionEntry } from './completedActionTimeline';
import { TodoOutcomeDetail } from './TodoOutcomeDetail';
import { TimelineMarker } from './TimelineMarker';
import { TimelineSection } from './TimelineSection';
import { sessionCommitmentCounts, sessionDate, sessionDateLabel, sortedSessions } from './sessionPresentation';
import { sessionStage } from './sessionStage';
import { UpcomingSession } from './UpcomingSession';
import { useSessionReviewStatus } from './useSessionReviewStatus';
import { useTherapistReview } from './useTherapistReview';
import { canUseFictionalTherapistReview } from './therapistReviewDomain';

export function JourneyScreen() {
  const library = useSharedRecordingLibrary();
  const { entryVersion, openPracticeCheckIn, refreshActions } = useMoodiPanel();
  const router = useRouter();
  // A saved entry opened from the chat. It shows once Journey has loaded it, and closing it clears the link.
  const { entry: linkedId } = useLocalSearchParams<{ entry?: string }>();
  const [chosen, setSelected] = useState<JourneyActionEntry | null>(null);
  const { data, error, loading: actionsLoading, settled, retry } = useFocusedActionData(loadJourney, entryVersion);
  const actionsError = error || data?.incomplete;
  const showHistoryFeedback = library.isLoading || actionsLoading || actionsError || library.error;
  const historyComplete = settled && !showHistoryFeedback;
  const sessions = sortedSessions(library.recordings);
  const commitmentCounts = sessionCommitmentCounts(sessions, settled && !error ? data?.actions ?? [] : []);
  const groups = completedActionTimeline(sessions, data?.entries ?? [], data?.activityAttempts ?? [],
    data?.practiceAttempts ?? [], data?.actions.filter(action => action.type === 'todo') ?? [], data?.notes ?? []);
  const selected = chosen ?? (linkedId ? groups.flat().find(item => item.id === linkedId) : undefined);
  function closeEntry() {
    setSelected(null);
    if (linkedId) router.setParams({ entry: undefined });
  }
  const practices = new Map(data?.actions.filter(isPracticeAction).map(action => [action.id, action.settings]));
  const practiceTitle = (actionId: string) => practiceEntryTitle(practices.get(actionId));
  const beforeFirst = groups[sessions.length];
  const hasHistory = sessions.length > 0 || beforeFirst.length > 0;
  const shortDate = (index: number) => sessionDate(sessions[index]).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return <Page title="Journey">
    <View>
      <UpcomingSession last={!hasHistory} onPrepare={() => router.push('/journey/pre-session-insights')} />
      {showHistoryFeedback ? <View style={styles.feedbackRow}>
        {hasHistory ? <TimelineMarker /> : null}
        <View style={styles.historyFeedback}>
          {library.isLoading ? <ActivityIndicator accessibilityLabel="Loading sessions" color={theme.colors.accent} /> : null}
          {actionsLoading ? <ActivityIndicator accessibilityLabel="Loading recorded actions" color={theme.colors.accent} /> : null}
          {actionsError ? <Card>
            <Text style={typography.error}>Some of your entries could not be loaded. Try again to see the full history.</Text>
            <Button secondary label="Retry recorded actions" onPress={retry} />
          </Card> : null}
          {library.error ? <Text accessibilityLiveRegion="polite" style={typography.error}>{library.error}</Text> : null}
        </View>
      </View> : null}
      {sessions.map((recording, index) => {
        const latest = index === 0;
        const count = recording.backendRecordingId ? commitmentCounts.get(recording.backendRecordingId) : undefined;
        return <View key={recording.id}>
          {latest && historyComplete && !groups[index].length ? <View style={styles.feedbackRow}>
            <TimelineMarker />
            <Text style={styles.emptyActions}>No action outcomes recorded&nbsp;yet</Text>
          </View> : null}
          <TimelineSection entries={groups[index]} onSelect={setSelected} practiceTitle={practiceTitle}
            earlierPeriod={latest ? undefined : `${shortDate(index)} – ${shortDate(index - 1)}`} />
          <ReviewedJourneySession recording={recording} latest={latest} count={count}
            last={index === sessions.length - 1 && !beforeFirst.length}
            onPress={() => router.push({ pathname: '/session/[id]', params: { id: recording.id } })} />
        </View>;
      })}
      <TimelineSection entries={beforeFirst} onSelect={setSelected} practiceTitle={practiceTitle} last
        earlierPeriod={sessions.length ? `Before ${shortDate(sessions.length - 1)}` : undefined} />
    </View>
    {historyComplete && !hasHistory ? <Card>
      <Text style={typography.heading}>Your journey starts here</Text>
      <Text style={typography.body}>Use the Moodi button to record a session. Saved sessions appear here.</Text>
    </Card> : null}
    {selected?.kind === 'todo' ? <TodoOutcomeDetail item={selected} onClose={closeEntry} /> : null}
    {selected?.kind === 'note' ? <JourneyNoteDetail note={selected.note} onClose={closeEntry} onChanged={refreshActions} /> : null}
    {selected?.kind === 'mood' ? <MoodEntryDetail entry={selected.entry} onClose={closeEntry} /> : null}
    {selected?.kind === 'practice' ? <PracticeAttemptDetail attempt={selected.attempt} title={practiceTitle(selected.attempt.action_id)}
      onClose={closeEntry} onEdit={() => {
        openPracticeCheckIn(selected.attempt.action_id, selected.attempt.id); closeEntry();
      }} /> : null}
    {selected?.kind === 'activity' ? <ActivityAttemptDetail attempt={selected.attempt}
      occurredAt={selected.occurredAt} onClose={closeEntry} /> : null}
  </Page>;
}
function ReviewedJourneySession({ recording, latest, last, count, onPress }: {
  recording: RecordingMetadata; latest: boolean; last: boolean; count?: number; onPress: () => void;
}) {
  const date = sessionDate(recording);
  const time = new Date(recording.createdAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const title = latest ? 'Last session' : 'Past session';
  const summary = currentSavedSummary(recording);
  const recordingId = canUseFictionalTherapistReview(workspacesEnabled(), isPrivateSession(), recording.demoCase) &&
    summary?.status === 'reviewed' ? recording.backendRecordingId : undefined;
  const therapist = useTherapistReview(recordingId, [summary?.draft_id, summary?.revision].join(':'));
  const { needsReview, error } = useSessionReviewStatus(therapist.review ? undefined : recording);
  const stage = sessionStage(recording, { review: therapist.review, needsReview,
    reviewStatusUnavailable: Boolean(error || therapist.error || !recording.backendRecordingId) });
  const commitments = count ? `${count} ${count === 1 ? 'commitment' : 'commitments'}` : undefined;
  const description = [title, date.toLocaleDateString(undefined, { dateStyle: 'long' }), time, stage.label, commitments];
  return <JourneySessionCard variant={latest ? 'recent' : 'past'} last={last} title={title}
    subtitle={`${sessionDateLabel(date)} · ${time}`} stage={stage} commitmentLabel={commitments}
    accessibilityLabel={description.filter(Boolean).join(', ')} onPress={onPress} />;
}

const styles = StyleSheet.create({
  feedbackRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  historyFeedback: { flex: 1, paddingVertical: 10, gap: 10 },
  emptyActions: { flex: 1, paddingVertical: theme.spacing.medium, ...typography.secondary },
});
