import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { prepareMoodSummary } from './actionsApi';
import type { MoodSummary, RatingEntry, RatingEntryValues } from './actionTypes';
import type { MoodDraftWriter } from './moodWizardDomain';

type DraftProps = {
  actionId: string;
  entryId: string;
  values: RatingEntryValues;
  writer: MoodDraftWriter;
  locked: boolean;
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
  const locked = draft?.locked ?? false;
  const autoGenerate = !savedEntry || savedEntry.ai_preparation?.status === 'ready' ||
    Boolean(savedEntry.values.reflection_answers?.some(answer => answer.question_id));
  const [summary, setSummary] = useState<MoodSummary | null | undefined>(initialSummary ?? undefined);
  const [requestCount, setRequestCount] = useState(0);
  const idle = !autoGenerate && !initialSummary && requestCount === 0;

  useEffect(() => {
    if (idle || (!requestCount && initialSummary && initialSummary.status !== 'pending')) return;

    const controller = new AbortController();
    let poll: ReturnType<typeof setTimeout> | undefined;
    const deadline = setTimeout(() => {
      controller.abort();
      setSummary(null);
    }, 46_000);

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
  }, [actionId, entryId, idle, initialSummary, requestCount, savedRevision, values, writer]);

  const pending = !idle && (summary === undefined || summary?.status === 'pending');
  const text = pending ? 'Summarizing your check-in…'
    : summary?.status === 'ready' ? summary.text : 'Moodi couldn’t summarize this check-in.';

  return <View style={styles.summary}>
    <Text accessibilityRole="header" style={styles.label}>Check-in summary</Text>
    {!idle ? <Text accessibilityLiveRegion="polite" style={styles.text}>{text}</Text> : null}
    {!pending && summary?.status !== 'ready' ?
      <Pressable accessibilityRole="button" disabled={locked} onPress={() => {
        setSummary(undefined);
        setRequestCount(count => count + 1);
      }} style={styles.retry}>
        <Text style={styles.retryText}>{idle ? 'Summarize check-in' : 'Retry summary'}</Text>
      </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  summary: {
    gap: 5, borderTopWidth: 1, borderTopColor: '#514D5A', paddingVertical: 10,
  },
  label: { color: '#D2C1FF', fontSize: 13, fontWeight: '700' },
  text: { color: '#F4EFF9', fontSize: 15, lineHeight: 22 },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  retryText: { color: '#D2C1FF', fontSize: 13, fontWeight: '700' },
});
