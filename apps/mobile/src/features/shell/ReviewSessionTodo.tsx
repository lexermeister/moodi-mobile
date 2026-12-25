import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { theme } from '@/ui/theme';
import { TodoRow } from '@/ui/TodoRow';
import { reviewableActionCandidates } from '../journey/sessionReviewDomain';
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
  const count = reviewableActionCandidates(recording.sessionInsights).length;
  const summaryReviewed = hasReviewedSummary(recording);
  const description = summaryReviewed ? 'Action review to finish' :
    count ? `Summary and ${count} ${count === 1 ? 'action' : 'actions'} to review` : 'Summary to review';
  return <TodoRow kind="session" title="Review session" subtitle={description}
    onPress={open} />;
}

const styles = StyleSheet.create({
  retry: { minHeight: 44, justifyContent: 'center' }, retryText: { color: theme.colors.accent, ...theme.type.label },
});
