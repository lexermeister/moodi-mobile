import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { createTherapistLink, revokeTherapistLink, type TherapistReview } from './therapistReviewApi';

type Props = {
  recordingId: string;
  review: TherapistReview;
  canShare: boolean;
  checking: boolean;
  refresh: () => void;
  update: (review: TherapistReview) => void;
  confirmEmpty?: () => Promise<unknown>;
};

export function TherapistSharePanel({ recordingId, review, canShare, checking, refresh, update, confirmEmpty }: Props) {
  const [created, setCreated] = useState<{ url: string; linkId: string | null }>();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string>();
  const [error, setError] = useState<string>();
  const working = useRef(false);
  const link = review.link_active && review.link_id === created?.linkId ? created?.url : undefined;
  const canOpenShareSheet = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function openShareSheet(url: string) {
    try {
      await navigator.share({
        title: 'Moodi',
        text: 'Review the fictional session summary and action plan in Moodi.',
        url,
      });
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) {
        setFeedback('Tap Share review link again or copy the link.');
      }
    }
  }

  async function run(intent: 'create_link' | 'share_link' | 'revoke' | 'confirm_empty') {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    setFeedback(undefined);
    try {
      if (intent === 'confirm_empty') {
        await confirmEmpty?.();
        refresh();
      } else if (intent === 'create_link') {
        const result = await createTherapistLink(recordingId, review);
        setCreated({ url: result.url, linkId: result.review.link_id });
        setOptionsOpen(true);
        update(result.review);
        if (canOpenShareSheet) await openShareSheet(result.url);
      } else if (intent === 'share_link') {
        if (link && canOpenShareSheet) await openShareSheet(link);
      } else if (review.link_id) {
        const result = await revokeTherapistLink(recordingId, review.link_id);
        setCreated(undefined);
        update(result);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Couldn’t update the fictional review.');
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setFeedback('Review link copied.');
    } catch {
      setFeedback('Select the review link to copy it.');
    }
  }

  const closed = review.status === 'approved' || review.status === 'rejected';
  const guidance = review.blocker === 'private_text' ? 'Only the fictional sample wording can be shared.' :
    review.blocker === 'summary' ? 'Review the summary to share it with a therapist.' :
    review.blocker === 'actions' ? 'Review the action plan to share it with a therapist.' :
    review.status === 'rejected' ? 'Update the summary or plan before sharing again.' : undefined;
  const showOptions = Boolean(review.link_id);
  const showShare = canShare && !closed && !review.link_active;
  const showConfirmEmpty = confirmEmpty && review.blocker === 'actions';

  return <View role="region" aria-label="Therapist sharing" style={therapistShareStyles.panel}>
    {guidance ? <Text style={typography.secondary}>{guidance}</Text> : null}
    {showConfirmEmpty || showShare || showOptions ? <View style={therapistShareStyles.controls}>
      {showConfirmEmpty ? <Button secondary label="Confirm no actions"
        disabled={busy || checking} onPress={() => void run('confirm_empty')} /> : null}
      {showShare ? <Button secondary label="Share with therapist"
        disabled={busy || checking} onPress={() => void run('create_link')} /> : null}
      {showOptions ? <Pressable accessibilityRole="button" aria-expanded={optionsOpen}
        onPress={() => setOptionsOpen(open => !open)} style={({ pressed }) => [styles.options, pressed && styles.pressed]}>
        <Text style={styles.optionLabel}>Link options</Text>
        <Text aria-hidden style={styles.chevron}>{optionsOpen ? '⌃' : '⌄'}</Text>
      </Pressable> : null}
    </View> : null}
    {showOptions && optionsOpen ? <View style={styles.details}>
      {review.link_active && review.expires_at ? <Text style={typography.caption}>
        Link expires {new Date(review.expires_at * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
      </Text> : null}
      {link ? <Text selectable accessibilityLabel="Fictional review link" style={styles.link}>{link}</Text> : null}
      <View style={therapistShareStyles.controls}>
        {link && canOpenShareSheet ? <Button compact label="Share review link" disabled={busy || checking}
          onPress={() => void run('share_link')} /> : null}
        {link ? <Button compact label="Copy review link" secondary={canOpenShareSheet} disabled={busy}
          onPress={() => void copyLink()} /> : null}
        {canShare && !closed && review.link_active ? <Button secondary compact label="Replace review link"
          disabled={busy || checking} onPress={() => void run('create_link')} /> : null}
        {review.link_active ? <Button variant="destructive" label="Revoke link"
          disabled={busy || checking} onPress={() => void run('revoke')} /> : null}
        <Button variant="tertiary" label={checking ? 'Checking status…' : 'Refresh review status'}
          disabled={busy || checking} onPress={refresh} />
      </View>
      {feedback && link ? <Text accessibilityLiveRegion="polite" style={typography.secondary}>{feedback}</Text> : null}
    </View> : null}
    {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
  </View>;
}

export const therapistShareStyles = StyleSheet.create({
  panel: { borderTopWidth: 1, borderTopColor: theme.colors.line, paddingTop: theme.spacing.small, gap: theme.spacing.tiny },
  controls: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: theme.spacing.compact },
});

const styles = StyleSheet.create({
  options: { minHeight: theme.control.target, minWidth: theme.control.target, flexDirection: 'row',
    alignItems: 'center', gap: theme.spacing.small, paddingHorizontal: theme.spacing.tiny },
  pressed: { opacity: 0.68 },
  optionLabel: { ...theme.type.label, color: theme.colors.accent },
  chevron: { ...theme.type.secondary, color: theme.colors.accent },
  details: { gap: theme.spacing.small, paddingBottom: theme.spacing.small },
  link: {
    ...typography.secondary, backgroundColor: theme.colors.soft,
    borderRadius: theme.radius.small, padding: theme.spacing.compact,
  },
});
