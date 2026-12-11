import { TodayPracticeActions } from '../actions/TodayPracticeActions';
import { StyleSheet, Text, View } from 'react-native';
import { Page, typography } from '@/ui/components';
import { useMoodiPanel } from './MoodiPanel';
import { RecentMoodChart } from './RecentMoodChart';
import { TodayMoodActions } from '../actions/TodayMoodActions';
import { TodayActivityActions } from '../actions/TodayActivityActions';
import { MoodEntriesSection } from '../actions/MoodEntriesSection';
import { ReviewSessionTodo } from './ReviewSessionTodo';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { TodoRow } from '@/ui/TodoRow';
import { listActions } from '../actions/actionsApi';
import { useFocusedActionData } from '../actions/useFocusedActionData';
import { TodoActionsSections } from '../actions/TodoActionsSections';
import { isTodoAction } from '../actions/todoTypes';

export function MoodiScreen() {
  const { entryVersion, openRecordingPrompt, openTodoAction } = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const { data: actions, error: actionsError } = useFocusedActionData(listActions, entryVersion);
  const todos = actions?.filter(isTodoAction) ?? [];
  const recordingActive = library.hasActiveSession;
  const firstSession = !recordingActive && !library.isLoading && !library.recordingsLoadFailed &&
    !library.isRestartingDemo && library.recordings.length === 0 && !actionsError && actions?.length === 0;
  return <Page>
    <View><Text style={typography.body}>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
      <Text style={typography.title}>Today</Text></View>
    <View style={styles.todo}><Text style={typography.heading}>{firstSession ? 'Next up' : 'To do'}</Text>
      {recordingActive ? <TodoRow kind="recording" title={library.isStopping ? 'Saving your recording…' : library.isPaused ? 'Recording paused' : library.isStarting ? 'Preparing the microphone…' : 'Recording in progress'}
        subtitle="Open recording controls" onPress={openRecordingPrompt} /> : firstSession ?
        <TodoRow kind="moodi" title="Start with Moodi" subtitle="Get ready to record your first session."
          onPress={openRecordingPrompt} /> : <ReviewSessionTodo />}
      <TodayMoodActions refreshKey={entryVersion} />
      <TodayActivityActions refreshKey={entryVersion} />
      <TodayPracticeActions refreshKey={entryVersion} />
      {todos.length ? <TodoActionsSections actions={todos} onOpen={openTodoAction} embedded /> : null}
    </View>
    <RecentMoodChart refreshKey={entryVersion} />
    <MoodEntriesSection refreshKey={entryVersion} />
  </Page>;
}

const styles = StyleSheet.create({
  todo: { gap: 9 },
});
