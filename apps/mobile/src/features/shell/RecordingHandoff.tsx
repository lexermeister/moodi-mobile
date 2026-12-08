import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { hasSessionTranscript, recordingHandoffState, sessionProcessingMessage } from '../journey/sessionPresentation';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { recordingRecovery, retryProcessingLabel } from '../recordings/recordingRecovery';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';

export function RecordingHandoff({ recording, onRecordAgain }: {
  recording?: RecordingMetadata;
  onRecordAgain: () => void;
}) {
  const router = useRouter();
  const library = useSharedRecordingLibrary();
  const state = recording ? recordingHandoffState(recording) : 'saving';
  const recovery = recording && recordingRecovery(recording);

  function openReview(view?: 'transcript') {
    if (recording) router.push({
      pathname: '/session/[id]',
      params: { id: recording.id, fromMoodi: '1', ...(view ? { view } : {}) },
    });
  }

  let title = 'Recording ended';
  let detail = 'Saving your recording…';
  if (state === 'ready') {
    title = 'Your session summary is ready';
    detail = '';
  } else if (state === 'limited') {
    title = 'I couldn’t make a reliable summary from this recording.';
    detail = '';
  } else if (state === 'failed') {
    title = recovery?.title ?? 'I couldn’t finish processing your recording.';
    detail = recovery?.message ?? 'You can try again using the saved audio.';
  } else if (recording) {
    title = 'Recording saved';
    detail = sessionProcessingMessage(recording) ?? 'Preparing your session summary…';
  }
  useRecordingAnnouncement(detail ? `${title.replace(/[.!?]$/, '')}. ${detail}` : title);

  return <>
    <View style={styles.message} aria-live="polite">
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {detail ? <Text style={styles.copy}>{detail}</Text> : null}
    </View>
    {state === 'ready' ? <View style={styles.actions}>
      <Button label="Review summary draft" onPress={() => openReview()} />
    </View> : null}
    {recording && (state === 'failed' || state === 'limited') ? <View style={styles.actions}>
      {hasSessionTranscript(recording) ? <Button secondary label="View transcript" onPress={() => openReview('transcript')} /> : null}
      {state === 'failed' && (recovery?.action === 'record' ? <>
        {recovery.offerPlayback ? <Button secondary label={library.playingId === recording.id ? 'Stop playback' : 'Play recording'}
          disabled={library.isBusy} onPress={() => void library.togglePlayback(recording)} /> : null}
        <Button label="Record again" disabled={library.isBusy} onPress={onRecordAgain} />
      </> : <Button label={retryProcessingLabel}
        disabled={library.isBusy} onPress={() => library.generateInsights(recording)} />)}
    </View> : null}
  </>;
}

const styles = StyleSheet.create({
  message: { alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: '#2C2835', borderRadius: 13, padding: 12, gap: 4 },
  title: { color: theme.colors.panelText, fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  copy: { color: theme.colors.panelMuted, fontSize: 15, lineHeight: 22 },
  actions: { alignSelf: 'flex-end', maxWidth: '100%', gap: 8 },
});
