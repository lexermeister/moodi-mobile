import { useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SymbolView } from 'expo-symbols';
import { Alert } from '@/ui/alert';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { MoodiHeader } from '../shell/MoodiHeader';
import { useMoodiPanel } from '../shell/MoodiPanel';
import { JourneySummary } from './JourneySummary';
import { SessionBack, SessionReviewLayout } from './SessionReviewLayout';
import { formatDuration, isProcessing } from './sessionPresentation';

export function SessionScreen() {
  const { id, activityCandidateId, justRecorded } = useLocalSearchParams<{ id: string; activityCandidateId?: string; justRecorded?: string }>();
  const library = useSharedRecordingLibrary();
  const { generateInsights } = library;
  const { openRecordingPrompt } = useMoodiPanel();
  const router = useRouter();
  const recording = library.recordings.find(item => item.id === id);
  const back = () => router.dismissTo('/journey');

  useEffect(() => {
    if (recording?.processingStatus === 'local') generateInsights(recording);
  }, [generateInsights, recording]);

  return <SafeAreaView style={styles.page}>
    <MoodiHeader showDemoReset={false} />
    {library.isLoading ? <ActivityIndicator color={theme.colors.accent} accessibilityLabel="Loading session" /> :
      recording ? <JourneySummary
        key={`${recording.id}:${recording.backendRecordingId ?? ''}:${recording.sessionInsights?.draft_id ?? ''}:${recording.sessionInsights?.source_version ?? ''}`}
        recording={recording}
        onClose={back}
        onRecordAgain={() => { back(); openRecordingPrompt(); }}
        justRecorded={justRecorded === '1'}
        initialActivityCandidateId={activityCandidateId}
        recordingDetails={<RecordingDetails recording={recording} />}
        transcript={<Transcript recording={recording} />}
      /> : <SessionReviewLayout>
        <SessionBack label="Timeline" onPress={back} />
        <Text accessibilityRole="header" style={typography.title}>Session unavailable</Text>
      </SessionReviewLayout>}
  </SafeAreaView>;
}

function RecordingDetails({ recording }: { recording: RecordingMetadata }) {
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const library = useSharedRecordingLibrary();
  const busy = library.hasActiveSession || library.isBusy;
  const playing = library.playingId === recording.id;
  const showRefresh = recording.processingStatus === 'completed' && recording.backendRecordingId &&
    !(recording.sessionInsightsReview?.draft_id && recording.sessionInsightsReview.draft_id === recording.sessionInsights?.draft_id &&
      recording.sessionInsightsReview.source_version === recording.sessionInsights?.source_version);

  return <View style={styles.recording}>
    <Text accessibilityRole="header" style={typography.heading}>Recording</Text>
    <Card>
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
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: transcriptOpen }}
        style={[styles.row, styles.divider]} onPress={() => setTranscriptOpen(value => !value)}>
        <View style={styles.icon}>
          <SymbolView name={{ ios: 'doc.text', android: 'description', web: 'description' }} size={18} tintColor={theme.colors.accent} />
        </View>
        <Text style={[styles.label, styles.copy]}>Transcript</Text>
        <Text style={styles.meta}>{transcriptOpen ? '⌄' : '›'}</Text>
      </Pressable>
      {transcriptOpen ? <Transcript recording={recording} /> : null}
    </Card>
    {library.error ? <Text accessibilityRole="alert" style={typography.error}>{library.error}</Text> : null}
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: optionsOpen }}
      onPress={() => setOptionsOpen(value => !value)} style={styles.options}>
      <Text style={styles.optionsText}>Recording options</Text>
    </Pressable>
    {optionsOpen ? <View style={styles.recording}>
      {showRefresh ? <Button secondary label="Refresh insights" disabled={busy} onPress={() => library.generateInsights(recording)} /> : null}
      <Button secondary label="Export recording" disabled={busy || isProcessing(recording)} onPress={() => void library.shareRecording(recording)} />
      <Button secondary label="Delete recording" disabled={busy || isProcessing(recording)}
        onPress={() => Alert.alert('Delete recording?', 'This removes the audio and saved session details from this device.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Delete', style: 'destructive', onPress: () => void library.deleteRecording(recording) },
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
  divider: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: 12 },
  icon: {
    width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.colors.soft,
  },
  copy: { flex: 1 },
  label: { fontSize: 15, fontWeight: '700', color: theme.colors.ink },
  meta: { fontSize: 13, color: theme.colors.muted },
  options: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  optionsText: { fontSize: 13, fontWeight: '700', color: theme.colors.accent },
  turn: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingVertical: 10, gap: 4 },
});
