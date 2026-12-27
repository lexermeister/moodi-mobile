import { isPrivateSession } from '../demo/workspaceSession';
import { useEffect, useState, type ReactNode } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';
import { Alert } from '@/ui/alert';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { recordingRecovery } from '../recordings/recordingRecovery';
import { currentSavedSummary } from '../recordings/sessionInsightsReviewTypes';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { canRestartDemo } from '../shell/useDemoReset';
import { JourneySummary } from './JourneySummary';
import { SessionBack, SessionReviewLayout } from './SessionReviewLayout';
import { formatDuration, isProcessing } from './sessionPresentation';

export function SessionScreen() {
  const { id, activityCandidateId, fromMoodi, fromToday, view } = useLocalSearchParams<{
    id: string; activityCandidateId?: string; fromMoodi?: string; fromToday?: string; view?: string;
  }>();
  const library = useSharedRecordingLibrary();
  const { generateInsights } = library;
  const { openRecordingPrompt, setOpen } = useMoodiPanel();
  const router = useRouter();
  const recording = library.recordings.find(item => item.id === id);
  const returnsToMoodi = fromMoodi === '1';
  const returnsToToday = fromToday === '1';
  const returnToOrigin = () => {
    if ((returnsToMoodi || returnsToToday) && router.canGoBack()) router.back();
    else router.dismissTo(returnsToMoodi || returnsToToday ? '/moodi' : '/journey');
  };
  const back = () => {
    if (returnsToMoodi && recording) {
      library.showRecordingHandoff(recording.id);
      openRecordingPrompt();
    }
    returnToOrigin();
  };
  const finishReview = () => {
    if (recording && library.finishedRecordingId === recording.id) {
      library.clearRecordingHandoff();
      setOpen(false);
    }
    returnToOrigin();
  };

  useEffect(() => {
    if (recording?.processingStatus === 'local') generateInsights(recording);
  }, [generateInsights, recording]);

  const navigation = <SessionBack label={returnsToMoodi ? 'Back to Moodi' : returnsToToday ? 'Back to Today' : 'Timeline'} onPress={back} />;
  return <SafeAreaView style={styles.page}>
    {library.isLoading ? <SessionReviewLayout navigation={navigation}>
      <ActivityIndicator color={theme.colors.accent} accessibilityLabel="Loading session" />
    </SessionReviewLayout> : recording ? <JourneySummary
        navigation={navigation}
        key={`${recording.id}:${recording.backendRecordingId ?? ''}:${recording.sessionInsights?.draft_id ?? ''}:${recording.sessionInsights?.source_version ?? ''}`}
        recording={recording}
        onClose={finishReview}
        onRecordAgain={() => {
          back();
          library.clearRecordingHandoff();
          openRecordingPrompt();
        }}
        initialTranscriptOpen={view === 'transcript'}
        initialActivityCandidateId={activityCandidateId}
        recordingDetails={reviewOptions => <RecordingDetails recording={recording} reviewOptions={reviewOptions} />}
        transcript={<Transcript recording={recording} />}
      /> : <SessionReviewLayout navigation={navigation}>
        <Text accessibilityRole="header" style={typography.title}>Session unavailable</Text>
      </SessionReviewLayout>}
  </SafeAreaView>;
}

function RecordingDetails({ recording, reviewOptions }: { recording: RecordingMetadata; reviewOptions: ReactNode }) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const library = useSharedRecordingLibrary();
  const busy = library.hasActiveSession || library.isBusy;
  const playing = library.playingId === recording.id;
  const canPlay = !recording.demoCase && recordingRecovery(recording)?.canPlay !== false;
  const summary = currentSavedSummary(recording);
  const showRefresh = recording.processingStatus === 'completed' && recording.backendRecordingId &&
    summary?.status !== 'reviewed' && (summary?.revision ?? 1) === 1;
  const error = library.error ? <Text accessibilityRole="alert" style={typography.error}>{library.error}</Text> : null;

  // Restart demo already clears a sample session, so only what is needed on this page stays, without a section of its own.
  if (recording.demoCase && canRestartDemo()) {
    return error || reviewOptions || showRefresh ? <View style={styles.recording}>
      {error}
      {reviewOptions}
      {showRefresh ? <Button variant="tertiary" label="Refresh insights" disabled={busy} onPress={() => library.generateInsights(recording)} /> : null}
    </View> : null;
  }

  return <View style={styles.recording}>
    <Text accessibilityRole="header" style={typography.heading}>{recording.demoCase ? 'Demo session' : 'Recording'}</Text>
    {canPlay ? <Card>
      <Pressable accessibilityRole="button" accessibilityLabel={playing ? 'Stop playback' : 'Play recording'}
        accessibilityState={{ disabled: busy }} disabled={busy} style={styles.row}
        onPress={() => void library.togglePlayback(recording)}>
        <View style={styles.icon}>
          <SymbolView name={playing ? { ios: 'stop.fill', android: 'stop', web: 'stop' } :
            { ios: 'play.fill', android: 'play_arrow', web: 'play_arrow' }} size={18} tintColor={theme.colors.accent} />
        </View>
        <View style={styles.copy}><Text style={styles.label}>Session audio</Text>
          <Text style={styles.meta}>{formatDuration(recording.durationMs)} · {playing ? 'Playing' : 'Saved'}</Text></View>
      </Pressable>
    </Card> : null}
    {error}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: optionsOpen }}
      onPress={() => setOptionsOpen(value => !value)} style={styles.options}>
      <Text style={styles.optionsText}>{recording.demoCase ? 'Session options' : 'Recording options'}</Text>
    </Pressable>
    {optionsOpen ? <View style={styles.recording}>
      {reviewOptions}
      {showRefresh ? <Button secondary label="Refresh insights" disabled={busy} onPress={() => library.generateInsights(recording)} /> : null}
      {canPlay ? <Button secondary label="Export recording" disabled={busy || isProcessing(recording)} onPress={() => void library.shareRecording(recording)} /> : null}
      <Button variant="destructive" label={isPrivateSession() ? 'Remove from history' : recording.demoCase ? 'Delete demo session' : 'Delete recording'} disabled={busy || isProcessing(recording)}
        onPress={() => Alert.alert(isPrivateSession() ? 'Remove from history?' : recording.demoCase ? 'Delete demo session?' : 'Delete recording?',
          isPrivateSession() ? 'This hides the session across devices. Audio, summaries, and linked actions stay on the server.'
            : recording.demoCase ? 'This removes the saved demo session from this device.'
            : 'This removes the audio and saved session details from this device.', [
            { text: 'Cancel', style: 'cancel' },
            { text: isPrivateSession() ? 'Remove' : 'Delete', style: 'destructive', onPress: () => void library.deleteRecording(recording) },
          ])} />
    </View> : null}
  </View>;
}

function Transcript({ recording }: { recording: RecordingMetadata }) {
  return recording.transcriptTurns?.length ? <View>
    {recording.transcriptTurns.map((turn, index) => <View key={index} style={styles.turn}>
      <Text style={styles.optionsText}>{turn.role === 'client' ? 'You' : 'Therapist'}</Text>
      <Text selectable style={typography.body}>{turn.text}</Text>
    </View>)}
  </View> : <Text selectable style={typography.body}>{recording.transcript || 'Transcript unavailable'}</Text>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.background },
  recording: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  icon: {
    width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.colors.soft,
  },
  copy: { flex: 1 },
  label: typography.card,
  meta: typography.caption,
  options: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  optionsText: { fontSize: 13, fontWeight: '700', color: theme.colors.accent },
  turn: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingVertical: 10, gap: 4 },
});
