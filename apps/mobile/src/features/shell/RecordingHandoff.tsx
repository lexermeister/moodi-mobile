import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { MoodiWave } from '@/ui/MoodiWave';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { hasSessionTranscript, recordingHandoffState, sessionProcessingMessage } from '../journey/sessionPresentation';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { recordingRecovery, retryProcessingLabel } from '../recordings/recordingRecovery';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';

export function RecordingHandoff({ recording, onRecordAgain, reduceMotion }: {
  recording?: RecordingMetadata;
  onRecordAgain: () => void;
  reduceMotion: boolean;
}) {
  const router = useRouter();
  const library = useSharedRecordingLibrary();
  const state = recording ? recordingHandoffState(recording) : 'saving';
  const recovery = recording && recordingRecovery(recording);
  const generatingDemo = recording?.demoCase && state === 'processing';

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
  if (recording?.demoCase) {
    if (state === 'ready') {
      title = 'Your session summary is ready';
    } else if (state === 'limited') {
      title = 'Moodi couldn’t summarize this demo session.';
      detail = 'You can still see the original fictional transcript.';
    } else if (state !== 'failed') {
      title = 'Generating summary…';
      detail = '';
    }
  }
  useRecordingAnnouncement(detail ? `${title.replace(/[.!?]$/, '')}. ${detail}` : title);

  return <>
    <View style={generatingDemo ? styles.generating : styles.message} aria-live="polite" accessibilityLiveRegion="polite">
      {generatingDemo ? <GeneratingWave reduceMotion={reduceMotion} /> : null}
      <Text accessibilityRole="header" style={generatingDemo ? styles.generatingTitle : styles.title}>{title}</Text>
      {detail ? <Text style={styles.copy}>{detail}</Text> : null}
    </View>
    {state === 'ready' ? <View style={styles.actions}>
      <Button agent label="Review summary draft" onPress={() => openReview()} />
    </View> : null}
    {recording && (state === 'failed' || state === 'limited') ? <View style={styles.actions}>
      {hasSessionTranscript(recording) ? <Button agent secondary label="View transcript" onPress={() => openReview('transcript')} /> : null}
      {state === 'failed' && (recovery?.action === 'record' ? <>
        {recovery.offerPlayback ? <Button agent secondary label={library.playingId === recording.id ? 'Stop playback' : 'Play recording'}
          disabled={library.isBusy} onPress={() => void library.togglePlayback(recording)} /> : null}
        <Button agent label="Record again" disabled={library.isBusy} onPress={onRecordAgain} />
      </> : <Button agent label={retryProcessingLabel}
        disabled={library.isBusy} onPress={() => library.generateInsights(recording)} />)}
    </View> : null}
  </>;
}

function GeneratingWave({ reduceMotion }: { reduceMotion: boolean }) {
  const [pulse] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduceMotion) return;
    const transition = (toValue: number) => Animated.timing(pulse, {
      toValue, duration: 1_200, easing: Easing.inOut(Easing.sin), isInteraction: false,
      useNativeDriver: Platform.OS !== 'web',
    });
    const animation = Animated.loop(Animated.sequence([transition(0.45), transition(1)]));
    animation.start();
    return () => { animation.stop(); pulse.setValue(1); };
  }, [pulse, reduceMotion]);
  return <Animated.View aria-hidden style={{ opacity: reduceMotion ? 1 : pulse }} testID="summary-wave">
    <MoodiWave color={theme.colors.panelAccent} width={32} />
  </Animated.View>;
}

const styles = StyleSheet.create({
  generating: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact,
    minHeight: theme.control.target },
  message: { gap: theme.spacing.small },
  generatingTitle: { ...theme.type.card, color: theme.colors.panelText, flexShrink: 1 },
  title: { color: theme.colors.panelText, ...theme.type.detail },
  copy: { color: theme.colors.panelMuted, ...theme.type.body },
  actions: { gap: theme.spacing.small },
});
