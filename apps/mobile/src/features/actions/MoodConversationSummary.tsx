import { theme } from '@/ui/theme';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { prepareMoodSummary } from './actionsApi';
import type { MoodSummary, RatingEntry, RatingEntryValues } from './actionTypes';
import { moodCheckInView } from './moodEntryPresentation';
import { hasMoodSummaryContent, MOOD_SUMMARY_TIMEOUT_MS } from './moodReflectionDomain';
import type { MoodDraftWriter } from './moodWizardDomain';

type DraftProps = {
  draft: RatingEntry;
  values: RatingEntryValues;
  writer: MoodDraftWriter;
  locked: boolean;
  allowAI: boolean;
};

/** What the entry will say, before it is saved. The guided review and the chat both show this under the ratings. */
export function MoodConversationSummary({ draft, values, writer, locked, allowAI }: DraftProps) {
  const { action_id: actionId, id: entryId } = draft;
  const canGenerate = allowAI && hasMoodSummaryContent(values);
  const [summary, setSummary] = useState<MoodSummary | null>();
  const [requestCount, setRequestCount] = useState(0);

  useEffect(() => {
    if (!canGenerate) return;

    const controller = new AbortController();
    let poll: ReturnType<typeof setTimeout> | undefined;
    const deadline = setTimeout(() => {
      controller.abort();
      setSummary(null);
    }, MOOD_SUMMARY_TIMEOUT_MS);

    async function request(revision: number, retry: boolean) {
      const entry = await prepareMoodSummary(actionId, entryId, revision, controller.signal, retry);
      if (controller.signal.aborted) return;
      setSummary(entry.ai_summary ?? null);
      if (entry.ai_summary?.status === 'pending') {
        poll = setTimeout(() => { void request(revision, false).catch(failed); }, 1200);
      } else {
        clearTimeout(deadline);
      }
    }

    function failed() {
      clearTimeout(deadline);
      if (!controller.signal.aborted) setSummary(null);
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
  }, [actionId, canGenerate, entryId, requestCount, values, writer]);

  const pending = canGenerate && (summary === undefined || summary?.status === 'pending');
  const { summary: text, note } = moodCheckInView({ ...draft, values, ai_summary: canGenerate ? summary : null });
  const canRetry = canGenerate && !pending && summary?.status !== 'ready';

  return <>{text ? <View style={styles.summary}>
    <Text accessibilityRole="header" style={styles.label}>Check-in summary</Text>
    {pending ? null : <Text accessibilityLiveRegion="polite" style={styles.text}>{text}</Text>}
    {pending ? <Text accessibilityLiveRegion="polite" style={styles.status}>Summarizing your answers…</Text> : null}
    {canRetry ? <Text accessibilityLiveRegion="polite" style={styles.status}>Moodi couldn’t summarize your answers, so these are your own words.</Text> : null}
    {canRetry ?
      <Pressable accessibilityRole="button" disabled={locked} onPress={() => {
        setSummary(undefined);
        setRequestCount(count => count + 1);
      }} style={styles.retry}>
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
