import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { MoodiWave } from '@/ui/MoodiWave';
import { MoodReminderCard } from '../actions/MoodReminderCard';
import { MoodPreparationCloud } from '../actions/MoodPreparationCloud';
import { MoodScale } from '../actions/MoodScale';

type Step = 'start' | 'preparing' | 'ready' | 'check-in' | 'review' | 'saved';

const sample = {
  reminder: 'If you have a moment, check in on how the evening feels after a full workday.',
  opening: 'In your last session, you planned to try a short walk after work. You logged feeling a little calmer after the walk. Take a moment to notice how the whole day felt.',
};

export function ReminderReplay() {
  const [step, setStep] = useState<Step>('start');
  const [mood, setMood] = useState<number | null>(null);

  useEffect(() => {
    if (step !== 'preparing') return;
    const timer = setTimeout(() => setStep('ready'), 2200);
    return () => clearTimeout(timer);
  }, [step]);

  function replay() {
    setMood(null);
    setStep('preparing');
  }

  const answering = step === 'check-in' || step === 'review';
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.toolbar}>
        <MoodiWave width={46} />
        {answering ? <Pressable accessibilityRole="button" accessibilityLabel="Close check-in"
          onPress={() => setStep('ready')} style={styles.close}>
          <Text style={styles.closeText}>Close</Text>
        </Pressable> : null}
      </View>
      <View style={styles.intro}>
        <Text role="heading" aria-level={1} style={typography.title}>
          {answering ? step === 'review' ? 'Review check-in' : 'Record mood' : 'Today'}
        </Text>
        {step === 'start' ? <Text style={typography.body}>Try a mood reminder using a fictional session and action history.</Text> : null}
      </View>
      {step === 'start' ? <Button label="Try a reminder" onPress={replay} /> : null}
      {step === 'preparing' ? <MoodPreparationCloud /> : null}
      {step === 'ready' ? <View accessibilityLiveRegion="polite">
        <MoodReminderCard text={sample.reminder} resume={mood !== null} onOpen={() => setStep('check-in')} />
      </View> : null}
      {step === 'check-in' ? <>
        <Text style={typography.body}>{sample.opening}</Text>
        <Text role="heading" aria-level={2} style={typography.heading}>How was your mood today?</Text>
        <MoodScale label="Mood" value={mood} onChange={setMood} low="Very low" high="Very good" appearance="light" compactAnchors />
        <Button label="Review check-in" disabled={mood === null} onPress={() => setStep('review')} />
      </> : null}
      {step === 'review' ? <>
        <View style={styles.review}>
          <Text style={typography.heading}>Mood</Text>
          <Text style={typography.body}>{mood} / 10</Text>
        </View>
        <Button label="Finish check-in" onPress={() => setStep('saved')} />
        <Button label="Edit rating" secondary onPress={() => setStep('check-in')} />
      </> : null}
      {step === 'saved' ? <>
        <View style={styles.intro} accessibilityLiveRegion="polite">
          <Text role="heading" aria-level={2} style={typography.heading}>Check-in complete</Text>
          <Text style={typography.body}>You’ve finished the sample. Your rating stays in this walkthrough.</Text>
        </View>
        <Button label="Replay reminder" secondary onPress={replay} />
      </> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { paddingHorizontal: 26, paddingTop: 32, paddingBottom: 40, gap: 18 },
  intro: { gap: 7 },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 },
  close: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
  closeText: { color: theme.colors.accent, fontWeight: '700', fontSize: 15 },
  review: { justifyContent: 'space-between', flexDirection: 'row', padding: 16, borderRadius: 14, backgroundColor: theme.colors.soft },
});
