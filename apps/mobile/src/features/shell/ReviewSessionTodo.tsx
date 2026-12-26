import { useCallback, useMemo } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '@/ui/theme';
import { TodoRow } from '@/ui/TodoRow';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { loadActionReview } from '../journey/actionReview';
import { pendingActions, reviewableActionCandidates, reviewRemaining } from '../journey/sessionReviewDomain';
import { sessionProcessingMessage } from '../journey/sessionPresentation';
import { sessionStage } from '../journey/sessionStage';
import type { useSessionReviewStatus } from '../journey/useSessionReviewStatus';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { hasReviewedSummary } from '../recordings/sessionInsightsReviewTypes';

export function ReviewSessionTodo({ recording, status }: {
  recording: RecordingMetadata | undefined;
  status: ReturnType<typeof useSessionReviewStatus>;
}) {
  const router = useRouter();
  const { needsReview, error, retry } = status;
  if (error) return <Pressable accessibilityRole="button" onPress={retry} style={styles.retry}>
    <Text style={styles.retryText}>Couldn’t check session review. Tap to retry.</Text>
  </Pressable>;
  if (!recording) return null;
  const open = () => router.push({ pathname: '/session/[id]', params: { id: recording.id, fromToday: '1' } });
  // A summary still being prepared, or one that stopped, is not "all caught up".
  const stage = sessionStage(recording).label;
  if (stage === 'Processing') return <TodoRow kind="session" title="Your session is on its way"
    subtitle={sessionProcessingMessage(recording) ?? undefined} onPress={open} />;
  if (stage === 'Needs retry') return <TodoRow kind="session" title="Check your last session"
    subtitle="It stopped before the summary was ready." onPress={open} />;
  if (needsReview !== true) return null;
  return <ReviewRow key={`${recording.id}:${recording.sessionInsights?.draft_id}`} recording={recording} onPress={open} />;
}

function ReviewRow({ recording, onPress }: { recording: RecordingMetadata; onPress: () => void }) {
  const { backendRecordingId: recordingId, sessionInsights: insights } = recording;
  const summaryReviewed = hasReviewedSummary(recording);
  const candidates = useMemo(() => summaryReviewed ? [] : reviewableActionCandidates(insights), [insights, summaryReviewed]);
  const { data, error } = useFocusedActionData(useCallback(async () => {
    if (!recordingId) return undefined;
    const reviews = await Promise.all(candidates.map(async candidate =>
      [candidate.id, await loadActionReview(recordingId, candidate)] as const));
    return pendingActions(candidates, Object.fromEntries(reviews)).length;
  }, [candidates, recordingId]));
  const actionsLeft = !candidates.length ? 0 : error ? undefined : data;
  return <TodoRow kind="session" title="Review session" subtitle={reviewRemaining(summaryReviewed, actionsLeft)}
    onPress={onPress} />;
}

const styles = StyleSheet.create({
  retry: { minHeight: 44, justifyContent: 'center' }, retryText: { color: theme.colors.accent, ...theme.type.label },
});
