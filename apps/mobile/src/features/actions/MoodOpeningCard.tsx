import { useEffect, useState } from 'react';
import { guidedStyles } from './GuidedActionUI';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { RatingEntry } from './actionTypes';
import { prepareMoodEntry } from './actionsApi';
import { formatMoodOpening, type MoodPreparation } from './moodPreparationDomain';
import { MoodPreparationCloud } from './MoodPreparationCloud';
import { moodCrisisSupport } from '../shell/crisisActions';

export function useMoodPreparation(actionId: string, entry?: RatingEntry, enabled = true) {
  const cached = entry?.ai_preparation;
  const cachedSupport = moodCrisisSupport(cached?.support, cached?.opening?.introduction);
  const extendingQuestions = entry?.status === 'draft' && cached?.status === 'ready' && cached.prompt_version === 'v1' && !cachedSupport;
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

export function MoodOpeningCard({ preparation, timeZone, allowGenerated = true, light = false, compact = false }: {
  preparation: MoodPreparation | null | undefined; timeZone: string; allowGenerated?: boolean; light?: boolean; compact?: boolean;
}) {
  const loading = !compact && allowGenerated && (preparation === undefined || preparation?.status === 'pending');
  const introduction = allowGenerated && preparation?.status === 'ready' ? preparation.opening?.introduction : null;
  return <View style={compact ? styles.compactCard : styles.card}>
    {loading ? <View style={styles.row}><ActivityIndicator size="small" color={light ? theme.colors.muted : theme.colors.panelAccent} />
      <Text accessibilityLiveRegion="polite" style={[styles.text, light && styles.light]}>Preparing your check-in…</Text></View>
      : <Text style={[styles.text, light && styles.light]}>
        {introduction ? formatMoodOpening(introduction, timeZone) : 'Take a moment to think back over your day.'}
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
      <Text accessibilityRole="alert" style={light ? typography.error : guidedStyles.error}>{message}</Text>
      <Button agent={!light} label="Try again" onPress={onRetry} />
      <Button agent={!light} variant="tertiary" label="Continue without AI" onPress={onContinueWithoutAI} />
    </>}
  </View>;
}

const styles = StyleSheet.create({
  // Also used inside a content-sized sheet, where a flexible height would collapse.
  wait: { flexGrow: 1, minHeight: 240, justifyContent: 'center', padding: theme.spacing.medium, gap: theme.spacing.compact },
  preparingWait: { justifyContent: 'flex-start', paddingTop: 32 },
  compactCard: { paddingVertical: theme.spacing.tiny },
  card: { flexShrink: 0, paddingVertical: theme.spacing.small },
  row: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.small },
  text: { ...guidedStyles.body, flexShrink: 1 },
  light: typography.secondary,
});
