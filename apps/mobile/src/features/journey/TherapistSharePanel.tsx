import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, Card, typography } from '@/ui/components';
import { theme } from '@/ui/theme';
import { createTherapistLink, revokeTherapistLink, type TherapistReview } from './therapistReviewApi';

const statusLabels = {
  ready: 'Ready to share',
  pending: 'Pending',
  approved: 'Therapist approved',
  rejected: 'Therapist rejected',
  expired: 'Link expired',
  revoked: 'Link revoked',
  changed: 'New review needed',
};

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
  const blocked = review.blocker === 'private_text' ?
    'This version includes custom wording. Use the fictional sample wording and share again.' :
    review.blocker === 'summary' ? 'Mark the summary reviewed to share it.' :
      review.blocker === 'actions' ? 'Finish reviewing the action plan to share it.' : undefined;

  return <Card>
    <View role="region" aria-labelledby="therapist-review-heading" style={styles.content}>
      <View style={styles.heading}>
        <Text nativeID="therapist-review-heading" accessibilityRole="header" aria-level={2}
          style={typography.heading}>Therapist review</Text>
        <Text style={typography.secondary}>Fictional demo only · No verified therapist</Text>
      </View>
      {review.status !== 'ready' || !blocked ? <Text accessibilityLiveRegion="polite" style={[
        typography.card,
        review.status === 'approved' && styles.approved,
        review.status === 'rejected' && styles.rejected,
      ]}>{statusLabels[review.status]}</Text> : null}
      {review.status === 'rejected' ? <Text style={typography.body}>
        Discuss the plan with your therapist, then update and review it here before sharing again.
      </Text> : null}
      {review.status === 'changed' && !blocked ? <Text style={typography.body}>
        The summary or action plan changed. Share this version for a new decision.
      </Text> : null}
      {blocked ? <Text style={typography.body}>{blocked}</Text> : null}
      {confirmEmpty && review.blocker === 'actions' ? <Button secondary label="Confirm no actions"
        disabled={busy || checking} onPress={() => void run('confirm_empty')} /> : null}
      {canShare && !closed ? <Button label={review.link_active ? 'Replace review link' : 'Share with therapist'}
        secondary={review.link_active} disabled={busy || checking} onPress={() => void run('create_link')} /> : null}
      {review.link_active && review.expires_at ? <Text style={typography.caption}>
        Link expires {new Date(review.expires_at * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
      </Text> : null}
      {link ? <>
        <Text selectable accessibilityLabel="Fictional review link" style={styles.link}>{link}</Text>
        {canOpenShareSheet ? <Button label="Share review link" disabled={busy || checking}
          onPress={() => void run('share_link')} /> : null}
        <Button label="Copy review link" secondary={canOpenShareSheet} disabled={busy} onPress={() => void copyLink()} />
      </> : null}
      {feedback && link ? <Text accessibilityLiveRegion="polite" style={typography.secondary}>{feedback}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={typography.error}>{error}</Text> : null}
      {review.link_active ? <Button variant="destructive" compact={false} label="Revoke link"
        disabled={busy || checking} onPress={() => void run('revoke')} /> : null}
      <Button variant="tertiary" compact={false} label={checking ? 'Checking status…' : 'Refresh review status'}
        disabled={busy || checking} onPress={refresh} />
    </View>
  </Card>;
}

const styles = StyleSheet.create({
  content: { gap: theme.spacing.compact },
  heading: { gap: theme.spacing.tiny },
  approved: { color: theme.colors.success },
  rejected: { color: theme.colors.error },
  link: {
    ...typography.secondary, backgroundColor: theme.colors.soft,
    borderRadius: theme.radius.small, padding: theme.spacing.compact,
  },
});
