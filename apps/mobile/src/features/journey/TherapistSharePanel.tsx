import { useRef, useState } from 'react';
import { Linking, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { Alert } from '@/ui/alert';
import { Button, typography } from '@/ui/components';
import { EntrySheet } from '@/ui/EntrySheet';
import { theme } from '@/ui/theme';
import { SessionStatusBadge } from './SessionStatusBadge';
import type { SessionStage } from './sessionStage';
import { createTherapistLink, revokeTherapistLink, type TherapistReview } from './therapistReviewApi';

export function TherapistSharePanel({ open, recordingId, stage, review, canShare, checking, refresh, update, onClose }: {
  open: boolean;
  recordingId: string;
  stage: SessionStage;
  review?: TherapistReview | null;
  canShare: boolean;
  checking: boolean;
  refresh: () => void;
  update: (review: TherapistReview) => void;
  onClose: () => void;
}) {
  const [created, setCreated] = useState<{ url: string; linkId: string | null }>();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [manualCopy, setManualCopy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string>();
  const [error, setError] = useState<string>();
  const working = useRef(false);
  const pending = review?.status === 'pending' && review.link_active;
  const link = pending && review.link_id === created?.linkId ? created?.url : undefined;
  const web = Platform.OS === 'web';
  const canOpenShareSheet = !web || (typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  const disabled = checking || busy;
  const newLink = canShare && review && !review.link_active;

  async function openShareSheet(url: string) {
    try {
      if (web) await navigator.share({
        title: 'Moodi', text: 'Review the fictional session summary and action plan in Moodi.', url,
      });
      else await Share.share({ title: 'Moodi', message: url });
    } catch (cause) {
      if (!(cause instanceof Error && cause.name === 'AbortError')) {
        setFeedback('Tap Share review link again or copy the link.');
      }
    }
  }

  async function run(intent: 'create' | 'revoke') {
    if (!review || working.current) return;
    working.current = true;
    setBusy(true);
    setManualCopy(false);
    setError(undefined);
    setFeedback(undefined);
    try {
      if (intent === 'create') {
        const result = await createTherapistLink(recordingId, review);
        // A reviewer may have saved a decision while the request was in flight.
        const isPending = result.review.status === 'pending' && result.review.link_active;
        setCreated(isPending ? { url: result.url, linkId: result.review.link_id } : undefined);
        update(result.review);
        setOptionsOpen(false);
        if (isPending && canOpenShareSheet) await openShareSheet(result.url);
      } else if (review.link_id) {
        update(await revokeTherapistLink(recordingId, review.link_id));
        setCreated(undefined);
        setOptionsOpen(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Couldn’t update the review link.');
      refresh();
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  function confirmChange(intent: 'create' | 'revoke') {
    const replace = intent === 'create';
    Alert.alert(replace ? 'Replace review link?' : 'Revoke review link?',
      replace ? 'The previous link will stop working.' : 'Anyone using this link will lose access. Saved decisions stay in your session.', [
        { text: 'Cancel', style: 'cancel' },
        { text: replace ? 'Replace link' : 'Revoke link', style: replace ? 'default' : 'destructive',
          onPress: () => void run(intent) },
      ]);
  }

  async function copyLink() {
    if (!link) return;
    if (!web) {
      setManualCopy(true);
      setFeedback('Select the link below to copy it.');
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setFeedback('Review link copied.');
    } catch {
      setManualCopy(true);
      setFeedback('Select the link below to copy it.');
    }
  }

  function close() {
    setManualCopy(false);
    setFeedback(undefined);
    setOptionsOpen(false);
    setError(undefined);
    onClose();
  }

  if (!open) return null;

  return <EntrySheet title="Review link" doneLabel="Close review link" closeLabel="Close" onClose={close}>
    <View role="region" aria-label="Therapist sharing" style={styles.panel}>
      <SessionStatusBadge stage={stage} announce />
      {review?.link_active && review.expires_at ? <Text style={typography.caption}>
        Expires {new Date(review.expires_at * 1_000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
      </Text> : null}
      {pending && !link ? <Text style={typography.secondary}>The existing link still works. Replace it if you need a new copy.</Text> : null}
      {newLink ? <>
        <Text style={typography.secondary}>Share the reviewed summary and action plan from this fictional session.</Text>
        <Button label="Create review link" disabled={disabled} onPress={() => void run('create')} />
      </> : null}
      {link ? <View style={styles.actions}>
        {canOpenShareSheet ? <View style={styles.action}><Button label="Share review link" disabled={disabled}
          onPress={() => { setFeedback(undefined); void openShareSheet(link); }} /></View> : null}
        <View style={styles.action}><Button label="Copy review link" secondary={canOpenShareSheet} disabled={disabled}
          onPress={() => void copyLink()} /></View>
        {!web ? <View style={styles.action}><Button label="Open review link" secondary disabled={disabled}
          onPress={() => void Linking.openURL(link).catch(() => { setManualCopy(true); setFeedback('Open the link below in your browser.'); })} /></View> : null}
      </View> : null}
      {feedback && link ? <Text accessibilityLiveRegion="polite" aria-live="polite" style={typography.secondary}>{feedback}</Text> : null}
      {(manualCopy || !web) && link ? <Text selectable accessibilityLabel="Fictional review link" style={styles.link}>{link}</Text> : null}
      {review?.link_active ? <>
        <Pressable accessibilityRole="button" aria-expanded={optionsOpen}
          onPress={() => setOptionsOpen(open => !open)} style={styles.options}>
          <Text style={styles.optionLabel}>Link options</Text>
          <Text aria-hidden style={styles.optionLabel}>{optionsOpen ? '⌃' : '⌄'}</Text>
        </Pressable>
        {optionsOpen ? <View style={styles.actions}>
          {pending && canShare ? <Button variant="tertiary" label="Replace review link" disabled={disabled}
            onPress={() => confirmChange('create')} /> : null}
          <Button variant="destructive" label="Revoke link" disabled={disabled} onPress={() => confirmChange('revoke')} />
        </View> : null}
      </> : null}
      {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
    </View>
  </EntrySheet>;
}

const styles = StyleSheet.create({
  panel: { gap: theme.spacing.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.small },
  action: { flexGrow: 1, flexShrink: 1, minWidth: 118 },
  options: { minHeight: theme.control.target, flexDirection: 'row', alignItems: 'center',
    alignSelf: 'flex-start', gap: theme.spacing.small },
  optionLabel: { ...theme.type.label, color: theme.colors.accent },
  link: { ...typography.secondary, backgroundColor: theme.colors.soft, padding: theme.spacing.small },
});
