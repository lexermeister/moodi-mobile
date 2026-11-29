import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { RatingEntry } from './actionTypes';
import { prepareMoodEntry } from './actionsApi';
import { formatMoodOpening, type MoodPreparation } from './moodPreparationDomain';
import { MoodPreparationCloud } from './MoodPreparationCloud';

export function useMoodPreparation(actionId: string, entry?: RatingEntry, enabled = true) {
  const extendingQuestions = entry?.status === 'draft' && entry.ai_preparation?.status === 'ready' && entry.ai_preparation.prompt_version === 'v1';
  const [preparation, setPreparation] = useState<MoodPreparation | null | undefined>(extendingQuestions ? undefined : entry?.ai_preparation ?? undefined);
  const [retryCount, setRetryCount] = useState(0);
  const entryId = entry?.id;
  const savedPreparation = entry?.ai_preparation;
  const confirmed = entry?.status === 'confirmed';
  useEffect(() => {
    if (!enabled || !entryId || confirmed || (savedPreparation && savedPreparation.status !== 'pending' && !extendingQuestions && retryCount === 0)) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const prepare = async () => {
      timeout = setTimeout(() => { controller.abort(); setPreparation(null); }, 60_000);
      try {
        const saved = await prepareMoodEntry(actionId, entryId!, controller.signal, retryCount > 0);
        if (controller.signal.aborted) return;
        setPreparation(saved.ai_preparation);
        if (saved.ai_preparation?.status === 'pending') timer = setTimeout(() => void prepare(), 1500);
      } catch {
        if (!controller.signal.aborted) setPreparation(null);
      } finally { if (timeout) clearTimeout(timeout); }
    };
    void prepare();
    return () => { controller.abort(); if (timer) clearTimeout(timer); if (timeout) clearTimeout(timeout); };
  }, [actionId, entryId, confirmed, savedPreparation, extendingQuestions, retryCount, enabled]);
  const retryPreparation = () => { setPreparation(undefined); setRetryCount(value => value + 1); };
  return { preparation, retryPreparation };
}

export function MoodOpeningCard({ preparation, timeZone, allowGenerated = true, light = false, contextualOnly = false }: {
  preparation: MoodPreparation | null | undefined; timeZone: string; allowGenerated?: boolean; light?: boolean; contextualOnly?: boolean;
}) {
  const loading = allowGenerated && (preparation === undefined || preparation?.status === 'pending');
  const introduction = allowGenerated && preparation?.status === 'ready' ? preparation.opening?.introduction : null;
  if (contextualOnly && !preparation?.opening?.source_ids.length) return null;
  return <View style={contextualOnly ? styles.compactCard : styles.card}>
    {loading ? <View style={styles.row}><ActivityIndicator size="small" color={light ? '#68716b' : '#C9B7FF'} />
      <Text accessibilityLiveRegion="polite" style={[styles.text, light && styles.light]}>Preparing your check-in…</Text></View>
      : <Text style={[styles.text, light && styles.light]}>
        {introduction ? formatMoodOpening(introduction, timeZone) : 'Take a moment to reflect on how the day felt overall.'}
      </Text>}
  </View>;
}

export function MoodPreparationWait({ preparation, onRetry, onContinueWithoutAI, light = false }: {
  preparation: MoodPreparation | null | undefined; onRetry: () => void; onContinueWithoutAI: () => void; light?: boolean;
}) {
  const loading = preparation === undefined || preparation?.status === 'pending';
  const message = preparation?.failure_reason === 'timeout' ? 'Preparing your check-in took too long. Please try again.'
    : 'Couldn’t prepare your check-in. Try again, or continue without AI.';
  return <View style={[styles.wait, loading && styles.preparingWait]}>
    {loading ? <MoodPreparationCloud /> : <>
      <Text accessibilityRole="alert" style={[styles.text, light && styles.light]}>{message}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={styles.fallbackButton}>
        <Text style={styles.fallbackText}>Try again</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onContinueWithoutAI} style={styles.secondaryButton}>
        <Text style={[styles.text, light && styles.light]}>Continue without AI</Text>
      </Pressable>
    </>}
  </View>;
}

const styles = StyleSheet.create({
  wait: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, gap: 16 },
  preparingWait: { justifyContent: 'flex-start', paddingTop: 32 },
  secondaryButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  fallbackButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: 10, backgroundColor: '#C9B7FF' },
  fallbackText: { color: '#24212E', fontWeight: '700' },
  compactCard: { paddingVertical: 6 },
  card: { minHeight: 128, flexShrink: 0, justifyContent: 'center', paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  text: { color: '#E4DFF0', fontSize: 15, lineHeight: 22 },
  light: { color: '#68716b' },
});
