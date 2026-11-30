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

export function MoodiScreen() {
  const { entryVersion, setOpen } = useMoodiPanel();
  const library = useSharedRecordingLibrary();
  const recordingActive = library.hasActiveSession;
  return <Page>
    <View><Text style={typography.body}>{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</Text>
      <Text style={typography.title}>Today</Text></View>
    <View style={styles.todo}><Text style={typography.heading}>To do</Text>
      {recordingActive ? <TodoRow kind="recording" title={library.isPaused ? 'Session paused' : library.isStopping ? 'Saving session' : 'Recording session'}
        subtitle={library.isPaused ? 'Open Moodi to resume or stop' : 'Open Moodi to see the session'} onPress={() => setOpen(true)} /> : <ReviewSessionTodo />}
      <TodayMoodActions refreshKey={entryVersion} />
      <TodayActivityActions refreshKey={entryVersion} />
      <TodayPracticeActions refreshKey={entryVersion} />
    </View>
    <RecentMoodChart refreshKey={entryVersion} />
    <MoodEntriesSection refreshKey={entryVersion} />
  </Page>;
}

const styles = StyleSheet.create({
  todo: { gap: 9 },
});
