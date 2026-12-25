import { TodayPracticeActions, useTodayPracticeActions } from '../actions/TodayPracticeActions';
import { StyleSheet, Text, View } from 'react-native';
import { theme } from '@/ui/theme';
import { Page, typography } from '@/ui/components';
import { useMoodiPanel } from './MoodiPanel';
import { RecentMoodChart } from './RecentMoodChart';
import { TodayMoodActions, useTodayMoodActions } from '../actions/TodayMoodActions';
import { TodayActivityActions, useTodayActivityActions } from '../actions/TodayActivityActions';
import { MoodEntriesSection } from '../actions/MoodEntriesSection';
import { sortedSessions } from '../journey/sessionPresentation';
import { useSessionReviewStatus } from '../journey/useSessionReviewStatus';
import { ReviewSessionTodo } from './ReviewSessionTodo';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { TodoRow } from '@/ui/TodoRow';
import { listActions } from '../actions/actionsApi';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { useLocalDay } from '../actions/useLocalDay';
import { TodoActionsSections } from '../actions/TodoActionsSections';
import { pendingTodos } from '../actions/todoDates';
import { isTodoAction } from '../actions/todoTypes';

export function MoodiScreen() {
  const { entryVersion, openRecordingPrompt, openTodoAction } = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const actions = useFocusedActionData(listActions, entryVersion);
  const mood = useTodayMoodActions(entryVersion);
  const day = useLocalDay();
  const activities = useTodayActivityActions(entryVersion, day);
  const practices = useTodayPracticeActions(entryVersion, day);
  const todos = pendingTodos(actions.data?.filter(isTodoAction) ?? []);
  const recordingActive = library.hasActiveSession;
  const recording = recordingActive ? undefined : sortedSessions(library.recordings)[0];
  const review = useSessionReviewStatus(recording);
  const recordingsReady = !library.isLoading && !library.recordingsLoadFailed && !library.isRestartingDemo;
  const firstSession = !recordingActive && recordingsReady && library.recordings.length === 0 &&
    !actions.error && actions.data?.length === 0;
  const actionsReady = [actions, mood, activities, practices].every(result => result.settled && !result.error);
  const caughtUp = recordingsReady && !recordingActive && !firstSession && actionsReady &&
    !review.error && review.needsReview === false && mood.data?.items.length === 0 &&
    activities.data?.length === 0 && practices.data?.length === 0 &&
    todos.length === 0;

  return <Page title="Today" subtitle={new Date().toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric',
  })}>
    <View style={styles.todo}><Text style={typography.heading}>{firstSession ? 'Next up' : 'To do'}</Text>
      {recordingActive ? <TodoRow kind="recording" title={library.isStopping ? 'Saving your recording…' : library.isPaused ? 'Recording paused' : library.isStarting ? 'Preparing the microphone…' : 'Recording in progress'}
        subtitle="Open recording controls" onPress={openRecordingPrompt} /> : firstSession ?
        <TodoRow kind="moodi" title="Start with Moodi" subtitle="Get ready to record your first session."
          onPress={openRecordingPrompt} /> : <ReviewSessionTodo recording={recording} status={review} />}
      <TodayMoodActions result={mood} refreshKey={entryVersion} />
      <TodayActivityActions result={activities} />
      <TodayPracticeActions result={practices} />
      {caughtUp ? <Text style={typography.body}>You’re all caught up.</Text> : null}
      {todos.length ? <TodoActionsSections actions={todos} onOpen={openTodoAction} embedded /> : null}
    </View>
    <RecentMoodChart refreshKey={entryVersion} />
    <MoodEntriesSection refreshKey={entryVersion} />
  </Page>;
}

const styles = StyleSheet.create({
  todo: { gap: theme.spacing.small },
});
