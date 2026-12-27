import { theme } from '@/ui/theme';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { prepareMoodSummary } from './actionsApi';
import type { MoodSummary, RatingEntry, RatingEntryValues } from './actionTypes';
import { moodCheckInView } from './moodEntryPresentation';
import { hasMoodSummaryContent, MOOD_SUMMARY_TIMEOUT_MS } from './moodReflectionDomain';
import type { MoodDraftWriter } from './moodWizardDomain';
import { moodCrisisSupport } from '../shell/crisisActions';

type SummaryRequest = {
  draft: RatingEntry;
  values: RatingEntryValues;
  writer: MoodDraftWriter;
  enabled: boolean;
  allowAI: boolean;
};

function summaryKey(values: RatingEntryValues) {
  return JSON.stringify([values.feelings, values.custom_feeling, values.context, values.thoughts,
    values.actions_taken, values.reflection_answers]);
}

/** Both check-ins wait for a safety result before they can confirm a review with written answers. */
export function useMoodSummary({ draft, values, writer, enabled, allowAI }: SummaryRequest) {
  const { action_id: actionId, id: entryId } = draft;
  const canCheck = enabled && hasMoodSummaryContent(values);
  const key = summaryKey(values);
  const cached = key === summaryKey(draft.values) && draft.ai_summary?.status === 'ready' ? draft.ai_summary : undefined;
  const [result, setResult] = useState<{ key: string; summary: MoodSummary | null }>();
  const summary = result?.key === key ? result.summary : cached;
  const [requestCount, setRequestCount] = useState(0);

  useEffect(() => {
    if (!canCheck || cached) return;

    const controller = new AbortController();
    const receive = (summary: MoodSummary | null) => setResult({ key, summary });
    let poll: ReturnType<typeof setTimeout> | undefined;
    const deadline = setTimeout(() => {
      controller.abort();
      receive(null);
    }, MOOD_SUMMARY_TIMEOUT_MS);

    async function request(revision: number, retry: boolean) {
      const entry = await prepareMoodSummary(actionId, entryId, revision, controller.signal, retry, !allowAI);
      if (controller.signal.aborted) return;
      const received = entry.ai_summary ?? null;
      if (allowAI && received?.status === 'pending') {
        poll = setTimeout(() => { void request(revision, false).catch(failed); }, 1200);
      } else {
        clearTimeout(deadline);
        receive(received?.status === 'pending' ? null : received);
      }
    }

    function failed() {
      clearTimeout(deadline);
      if (!controller.signal.aborted) receive(null);
    }

    void writer.save(values).then(revision => {
      if (controller.signal.aborted) return;
      if (revision == null) failed();
      else return request(revision, requestCount > 0);
    }).catch(failed);

    return () => {
      controller.abort();
      clearTimeout(poll);
      clearTimeout(deadline);
    };
  }, [actionId, allowAI, cached, canCheck, entryId, key, requestCount, values, writer]);

  const pending = canCheck && summary === undefined;
  const support = summary?.status === 'ready' ? moodCrisisSupport(summary.support, summary.text) : null;
  return {
    key, pending, support,
    summary: allowAI && !support ? summary : null,
    canRetry: canCheck && allowAI && !pending && summary?.status !== 'ready',
    retry() { setResult(undefined); setRequestCount(count => count + 1); },
  };
}

/** What the entry will say, before it is saved. */
export function MoodConversationSummary({ draft, values, locked, review }: {
  draft: RatingEntry; values: RatingEntryValues; locked: boolean; review: ReturnType<typeof useMoodSummary>;
}) {
  const { pending, canRetry } = review;
  const { summary: text, note } = moodCheckInView({ ...draft, values, ai_summary: review.summary });

  return <>{text ? <View style={styles.summary}>
    <Text accessibilityRole="header" style={styles.label}>Check-in summary</Text>
    {pending ? null : <Text accessibilityLiveRegion="polite" style={styles.text}>{text}</Text>}
    {pending ? <Text accessibilityLiveRegion="polite" style={styles.status}>Summarizing your answers…</Text> : null}
    {canRetry ? <Text accessibilityLiveRegion="polite" style={styles.status}>Moodi couldn’t summarize your answers, so these are your own words.</Text> : null}
    {canRetry ?
      <Pressable accessibilityRole="button" disabled={locked} onPress={review.retry} style={styles.retry}>
        <Text style={styles.retryText}>Retry summary</Text>
      </Pressable> : null}
  </View> : null}
  {note ? <View style={styles.summary}>
    <Text accessibilityRole="header" style={styles.label}>Your note for next session</Text>
    <Text style={styles.text}>{note}</Text>
  </View> : null}</>;
}

const styles = StyleSheet.create({
  summary: {
    gap: 5, borderTopWidth: 1, borderTopColor: theme.colors.panelLine, paddingVertical: 10,
  },
  label: { color: theme.colors.panelAccent, ...theme.type.secondary, fontWeight: '600' },
  text: { color: theme.colors.panelText, ...theme.type.body },
  status: { color: theme.colors.panelMuted, fontSize: 13, lineHeight: 20 },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  retryText: { color: theme.colors.panelAccent, ...theme.type.secondary, fontWeight: '600' },
});
