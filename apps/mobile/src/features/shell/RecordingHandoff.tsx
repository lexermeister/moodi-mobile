import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { hasSessionTranscript, recordingHandoffState, sessionProcessingMessage } from '../journey/sessionPresentation';
import { useSharedRecordingLibrary } from '../recordings/RecordingLibraryProvider';
import { recordingRecovery, retryProcessingLabel } from '../recordings/recordingRecovery';
import type { RecordingMetadata } from '../recordings/recordingStorage';
import { useRecordingAnnouncement } from '../recordings/useRecordingAnnouncement';

const summaryActivities = ['Reading the conversation…', 'Finding the key moments…',
  'Drafting the summary…', 'Identifying agreed actions…'];
const activityInterval = 3_200;

export function RecordingHandoff({ recording, onRecordAgain, reduceMotion }: {
  recording?: RecordingMetadata;
  onRecordAgain: () => void;
  reduceMotion: boolean;
}) {
  const router = useRouter();
  const library = useSharedRecordingLibrary();
  const state = recording ? recordingHandoffState(recording) : 'saving';
  const recovery = recording && recordingRecovery(recording);
  const working = state === 'saving' || state === 'processing';
  const summarizing = recording?.processingStatus === 'ready_for_insights' || recording?.processingStatus === 'generating_insights';

  function openReview(view?: 'transcript') {
    if (recording) router.push({
      pathname: '/session/[id]',
      params: { id: recording.id, fromMoodi: '1', ...(view ? { view } : {}) },
    });
  }

  let title = 'Saving your recording…';
  let detail = '';
  if (state === 'ready') {
    title = 'Your session summary is ready';
  } else if (state === 'limited') {
    title = recording?.demoCase ? 'Moodi couldn’t summarize this demo session.' : 'I couldn’t make a reliable summary from this recording.';
    detail = recording?.demoCase ? 'You can still see the original fictional transcript.' : '';
  } else if (state === 'failed') {
    title = recovery?.title ?? 'I couldn’t finish processing your recording.';
    detail = recovery?.message ?? 'You can try again using the saved audio.';
  } else if (recording) {
    if (summarizing) title = 'Preparing your session summary…';
    else if (recording.demoCase) title = 'Loading the sample transcript…';
    else title = sessionProcessingMessage(recording) ?? 'Preparing your recording…';
  }
  useRecordingAnnouncement(detail ? `${title.replace(/[.!?]$/, '')}. ${detail}` : title);

  return <>
    {working ? <View style={styles.generating}>
      <GeneratingWave reduceMotion={reduceMotion} />
      {summarizing ? <SummaryProgress key={recording?.id} /> : null}
      <Text role="status" aria-live="polite" accessibilityLiveRegion="polite"
        style={summarizing ? styles.announcement : styles.generatingTitle}>{title}</Text>
    </View> : <View style={styles.message} aria-live="polite" accessibilityLiveRegion="polite">
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {detail ? <Text style={styles.copy}>{detail}</Text> : null}
    </View>}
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

function SummaryProgress() {
  const [activity, setActivity] = useState(0);
  useEffect(() => {
    if (activity === summaryActivities.length - 1) return;
    const timer = setTimeout(() => setActivity(activity + 1), activityInterval);
    return () => clearTimeout(timer);
  }, [activity]);
  // The changing descriptions are visual. Assistive technology gets the stable processing status once.
  return <Text aria-hidden testID="summary-activity" style={styles.generatingTitle}>{summaryActivities[activity]}</Text>;
}

function GeneratingWave({ reduceMotion }: { reduceMotion: boolean }) {
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduceMotion) return;
    const animation = Animated.loop(Animated.timing(pulse, {
      toValue: 1, duration: 1_300, easing: Easing.linear, isInteraction: false,
      useNativeDriver: Platform.OS !== 'web',
    }));
    animation.start();
    return () => { animation.stop(); pulse.setValue(0); };
  }, [pulse, reduceMotion]);
  return <View aria-hidden testID="summary-wave" style={styles.wave}>
    {[0, 1, 2].map(index => <Animated.View key={index} style={[styles.dot, {
      transform: [{ translateY: reduceMotion ? 0 : pulse.interpolate({
        inputRange: [0, 0.12 + index * 0.17, 0.32 + index * 0.17, 0.53 + index * 0.17, 1],
        outputRange: [0, 0, -4, 0, 0],
      }) }],
    }]} />)}
  </View>;
}

const styles = StyleSheet.create({
  generating: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact,
    minHeight: theme.control.target },
  message: { gap: theme.spacing.small },
  generatingTitle: { ...theme.type.card, color: theme.colors.panelText, flexShrink: 1 },
  announcement: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  wave: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 6, height: 6, borderRadius: theme.radius.pill, backgroundColor: theme.colors.panelAccent },
  title: { color: theme.colors.panelText, ...theme.type.detail },
  copy: { color: theme.colors.panelMuted, ...theme.type.body },
  actions: { gap: theme.spacing.small },
});
