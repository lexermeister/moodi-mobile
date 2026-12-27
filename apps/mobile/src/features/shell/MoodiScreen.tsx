import { StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { Page, typography } from '@/ui/components';
import { useMoodiPanel } from './MoodiPanel';
import { RecentMoodChart } from './RecentMoodChart';
import { HOME_ROWS } from '../actions/homeRows';
import { PendingCheckIns, usePendingCheckIns } from '../actions/PendingCheckIns';
import { sortedSessions } from '../journey/sessionPresentation';
import { sessionStage } from '../journey/sessionStage';
import { useSessionReviewStatus } from '../journey/useSessionReviewStatus';
import { ReviewSessionTodo } from './ReviewSessionTodo';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { TodoRow } from '@/ui/TodoRow';
import { useLocalDay } from '../actions/useLocalDay';
import { localCalendarDate } from '../journey/upcomingSessionDateTime';

export function MoodiScreen() {
  const { entryVersion, openRecordingPrompt } = useMoodiPanel();
  const day = useLocalDay();
  const library = useSharedRecordingLibrary();
  const recordingActive = library.hasActiveSession;
  const recording = recordingActive ? undefined : sortedSessions(library.recordings)[0];
  const review = useSessionReviewStatus(recording);
  const stage = recording && sessionStage(recording).label;
  const sessionSettled = stage !== 'Processing' && stage !== 'Needs retry';
  // The session or recording row comes first and takes one of the places.
  const sessionRow = recordingActive || !sessionSettled || review.error || review.needsReview === true;
  const pending = usePendingCheckIns(entryVersion, sessionRow ? HOME_ROWS.max - 1 : HOME_ROWS.max);
  const recordingsReady = !library.isLoading && !library.recordingsLoadFailed && !library.isRestartingDemo;
  const firstSession = !recordingActive && recordingsReady && library.recordings.length === 0 &&
    !pending.actions.error && pending.actions.data?.length === 0;
  const caughtUp = recordingsReady && !recordingActive && !firstSession && sessionSettled &&
    !review.error && review.needsReview === false && pending.ready && pending.count === 0;

  return <Page title="Today" subtitle={localCalendarDate(day).toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric',
  })}>
    <View style={styles.todo}><Text style={typography.heading}>{firstSession ? 'Next up' : 'To do'}</Text>
      {recordingActive ? <TodoRow kind="recording" title={library.isStopping ? 'Saving your recording…' : library.isPaused ? 'Recording paused' : library.isStarting ? 'Preparing the microphone…' : 'Recording in progress'}
        subtitle="Open recording controls" onPress={openRecordingPrompt} /> : firstSession ?
        <TodoRow kind="moodi" title="Start with Moodi" subtitle="Get ready to record your first session."
          onPress={openRecordingPrompt} /> : <ReviewSessionTodo recording={recording} status={review} />}
      <PendingCheckIns pending={pending} />
      {caughtUp ? <Text style={typography.body}>You’re all caught up.</Text> : null}
    </View>
    <RecentMoodChart refreshKey={entryVersion} />
  </Page>;
}

const styles = StyleSheet.create({
  todo: { gap: theme.spacing.small },
});
