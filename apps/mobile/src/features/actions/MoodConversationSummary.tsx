import { theme } from '@/ui/theme';
import { typography } from '@/ui/components';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { prepareMoodSummary } from './actionsApi';
import type { MoodSummary, RatingEntry, RatingEntryValues } from './actionTypes';
import { hasMoodSummaryContent, MOOD_SUMMARY_TIMEOUT_MS } from './moodReflectionDomain';
import { moodRatingsSummary, type MoodDraftWriter } from './moodWizardDomain';

type DraftProps = {
  actionId: string;
  entryId: string;
  values: RatingEntryValues;
  writer: MoodDraftWriter;
  locked: boolean;
  allowAI: boolean;
};

export function MoodConversationSummary(props: DraftProps | { entry: RatingEntry }) {
  const savedEntry = 'entry' in props ? props.entry : null;
  const draft = 'entry' in props ? null : props;
  const actionId = 'entry' in props ? props.entry.action_id : props.actionId;
  const entryId = 'entry' in props ? props.entry.id : props.entryId;
  const savedRevision = savedEntry?.revision;
  const initialSummary = savedEntry?.ai_summary;
  const writer = draft?.writer;
  const values = draft?.values;
  const checkInValues = 'entry' in props ? props.entry.values : props.values;
  const locked = draft?.locked ?? false;
  const canGenerate = (draft?.allowAI ?? true) && hasMoodSummaryContent(checkInValues);
  const autoGenerate = !savedEntry || savedEntry.ai_preparation?.status === 'ready' ||
    Boolean(savedEntry.values.reflection_answers?.some(answer => answer.question_id));
  const [summary, setSummary] = useState<MoodSummary | null | undefined>(initialSummary ?? undefined);
  const [requestCount, setRequestCount] = useState(0);
  const idle = !autoGenerate && !initialSummary && requestCount === 0;

  useEffect(() => {
    if (!canGenerate || idle || (!requestCount && initialSummary && initialSummary.status !== 'pending')) return;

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

    const save = writer && values ? writer.save(values) : Promise.resolve(savedRevision);
    void save.then(revision => {
      if (controller.signal.aborted) return;
      if (revision == null) failed();
      else return request(revision, requestCount > 0);
    }).catch(failed);

    return () => {
      controller.abort();
      clearTimeout(poll);
      clearTimeout(deadline);
    };
  }, [actionId, canGenerate, entryId, idle, initialSummary, requestCount, savedRevision, values, writer]);

  const pending = canGenerate && !idle && (summary === undefined || summary?.status === 'pending');
  const ready = summary?.status === 'ready';
  const text = ready ? summary.text : moodRatingsSummary(checkInValues);
  const canRetry = canGenerate && !pending && !ready;
  if (!canGenerate && !text) return null;

  const styles = savedEntry ? reading : agent;
  return <View style={styles.summary}>
    <Text accessibilityRole="header" style={styles.label}>Check-in summary</Text>
    {text ? <Text accessibilityLiveRegion="polite" style={styles.text}>{text}</Text> : null}
    {pending ? <Text accessibilityLiveRegion="polite" style={styles.status}>Summarizing your answers…</Text> : null}
    {canRetry && !idle ? <Text accessibilityLiveRegion="polite" style={styles.status}>Moodi couldn’t summarize your answers.</Text> : null}
    {canRetry ?
      <Pressable accessibilityRole="button" disabled={locked} onPress={() => {
        setSummary(undefined);
        setRequestCount(count => count + 1);
      }} style={styles.retry}>
        <Text style={styles.retryText}>{idle ? 'Summarize check-in' : 'Retry summary'}</Text>
      </Pressable> : null}
  </View>;
}

const agent = StyleSheet.create({
  summary: {
    gap: 5, borderTopWidth: 1, borderTopColor: theme.colors.panelLine, paddingVertical: 10,
  },
  label: { color: theme.colors.panelAccent, ...theme.type.secondary, fontWeight: '600' },
  text: { color: theme.colors.panelText, ...theme.type.body },
  status: { color: theme.colors.panelMuted, fontSize: 13, lineHeight: 20 },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  retryText: { color: theme.colors.panelAccent, ...theme.type.secondary, fontWeight: '600' },
});

const reading = StyleSheet.create({
  summary: { ...agent.summary, borderTopColor: theme.colors.line },
  label: typography.card,
  text: typography.body,
  status: typography.secondary,
  retry: agent.retry,
  retryText: { ...theme.type.label, color: theme.colors.accent },
});
