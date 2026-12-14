import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { prepareMoodReflection } from './actionsApi';
import type { RatingEntryValues } from './actionTypes';
import { MoodOpeningCard } from './MoodOpeningCard';
import { formatMoodOpening, type MoodPreparation } from './moodPreparationDomain';
import { MoodResponseDots } from './MoodPreparationCloud';
import { captureReflectionDraft, type MoodReflection } from './moodReflectionDomain';
import { MEASUREMENTS, type MoodDraftWriter } from './moodWizardDomain';

function ReflectionWait({ startedAt, saving }: { startedAt?: string; saving: boolean }) {
  const [showDots, setShowDots] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const elapsed = startedAt ? Math.max(0, Date.now() - Date.parse(startedAt)) : 0;
    const dots = setTimeout(() => setShowDots(true), Math.max(0, 400 - elapsed));
    const longer = setTimeout(() => setSlow(true), Math.max(0, 6000 - elapsed));
    return () => { clearTimeout(dots); clearTimeout(longer); };
  }, [startedAt]);
  return <View style={styles.wait}>
    {showDots ? <MoodResponseDots /> : null}
    {slow ? <Text accessibilityLiveRegion="polite" style={styles.secondaryText}>{saving ? 'Saving your check-in…' : 'Taking a little longer…'}</Text> : null}
  </View>;
}

type Props = {
  actionId: string;
  entryId: string;
  writer: MoodDraftWriter;
  values: RatingEntryValues;
  initial?: MoodReflection | null;
  timeZone: string;
  ratingPrompt: string;
  preparation: MoodPreparation | null | undefined;
  manual: boolean;
  locked: boolean;
  error: string | null;
  update: (patch: Partial<RatingEntryValues>) => void;
  onBack: () => void;
  onReview: (values: RatingEntryValues) => void;
};

export function MoodReflectionStep({
  actionId, entryId, writer, values, initial, timeZone, preparation, ratingPrompt, manual, locked, error, update, onBack, onReview,
}: Props) {
  const [cached] = useState(initial);
  const [reflection, setReflection] = useState<MoodReflection | null | undefined>(cached ?? undefined);
  const [retryCount, setRetryCount] = useState(0);
  const [savingDraft, setSavingDraft] = useState(!cached);
  const [saveFailed, setSaveFailed] = useState(false);
  const [editingNote, setEditingNote] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const followReply = useRef(true);
  const latest = useRef(values);
  useEffect(() => { latest.current = values; }, [values]);

  useEffect(() => {
    if (manual || (!retryCount && (cached?.status === 'ready' || cached?.status === 'unavailable'))) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    const request = async (revision: number, retry: boolean) => {
      try {
        const saved = await prepareMoodReflection(actionId, entryId, revision, controller.signal, retry);
        if (controller.signal.aborted) return;
        setReflection(saved.ai_reflection ?? null);
        if (saved.ai_reflection?.status === 'pending') {
          timer = setTimeout(() => void request(revision, false), 1200);
        } else {
          clearTimeout(deadline);
        }
      } catch {
        clearTimeout(deadline);
        if (!controller.signal.aborted) setReflection(null);
      }
    };
    void writer.save(latest.current).then(revision => {
      if (controller.signal.aborted) return;
      if (revision === null) throw new Error('Missing check-in revision');
      setSavingDraft(false);
      deadline = setTimeout(() => {
        controller.abort();
        setReflection(null);
      }, 46_000);
      void request(revision, retryCount > 0);
    }).catch(() => {
      if (controller.signal.aborted) return;
      setSavingDraft(false);
      setSaveFailed(true);
      setReflection(null);
    });
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearTimeout(deadline);
    };
  }, [actionId, cached, entryId, manual, retryCount, writer]);

  const answers = values.reflection_answers ?? [];
  const lastAnswer = answers.at(-1)?.answer;
  const reply = reflection?.reply;
  const question = reply?.kind === 'question' ? formatMoodOpening(reply.text, timeZone) : null;
  const pending = !manual && (reflection === undefined || reflection?.status === 'pending');
  const unavailable = !manual && (reflection === null || reflection?.status === 'unavailable');
  const reviewLabel = question && !values.reflection_draft?.trim() ? 'Skip question and review'
    : pending ? 'Review without waiting' : 'Review check-in';
  const canAddNote = (manual || unavailable) && answers.length === 0;
  const proposed = reply?.kind === 'note' ? reply.text : null;
  const complete = reply?.kind === 'note' || reply?.kind === 'finish';
  const note = values.session_note_draft ?? values.session_note ?? proposed ??
    ((manual || unavailable) ? (values.reflection_draft?.trim() || lastAnswer) : null);
  const marked = Boolean(values.session_note);
  const ratings = [
    ['Mood', values.mood_label ?? values.mood_value],
    ...MEASUREMENTS.map(item => [item.label, values[item.field]] as const),
  ] as const;

  function send() {
    if (locked || !values.reflection_draft?.trim() || !question) return;
    Keyboard.dismiss();
    update(captureReflectionDraft(values, reflection));
  }

  function review() {
    Keyboard.dismiss();
    onReview(captureReflectionDraft(values, question ? reflection : null));
  }

  return <>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}
      onScroll={({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }) => {
        followReply.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 64;
      }}
      scrollEventThrottle={100}
      onContentSizeChange={() => { if (followReply.current) scroll.current?.scrollToEnd({ animated: false }); }}>
      <Pressable accessibilityRole="button" disabled={locked} onPress={onBack} style={styles.link}>
        <Text style={styles.linkText}>‹ Back to ratings</Text>
      </Pressable>
      <MoodOpeningCard preparation={preparation} timeZone={timeZone} compact />
      <Text style={styles.question}>{ratingPrompt}</Text>
      <View style={styles.ratings}>
        {ratings.map(([label, score]) => score == null ? null :
          <View key={label} style={styles.rating}><Text style={styles.ratingText}>{label} <Text style={styles.ratingScore}>{score}</Text></Text></View>)}
      </View>
      {values.context ? <View style={styles.answer}><Text style={styles.answerText}>{values.context}</Text></View> : null}
      {answers.map((turn, index) => <View key={turn.question_id ?? index} style={styles.turn}>
        {turn.question ? <Text accessibilityLabel={`Moodi. ${formatMoodOpening(turn.question, timeZone)}`}
          style={styles.question}>{formatMoodOpening(turn.question, timeZone)}</Text> : null}
        <View style={styles.answer}><Text accessibilityLabel={`You. ${turn.answer}`} style={styles.answerText}>{turn.answer}</Text></View>
      </View>)}
      {pending ? <ReflectionWait key={retryCount} startedAt={reflection?.started_at} saving={savingDraft} /> : null}
      {unavailable ? <View style={styles.failure}>
        <Text accessibilityLiveRegion="polite" style={styles.secondaryText}>
          {saveFailed ? 'Couldn’t save your check-in. Try again to send it.'
            : 'Moodi couldn’t prepare a reply. You can try again or review your check-in.'}
        </Text>
        <Pressable accessibilityRole="button" disabled={locked} onPress={() => {
          setSavingDraft(true);
          setSaveFailed(false);
          setReflection(undefined);
          setRetryCount(count => count + 1);
        }} style={styles.link}><Text style={styles.linkText}>Try again</Text></Pressable>
      </View> : null}
      {complete ? <Text accessibilityLiveRegion="polite" style={styles.closing}>
        Thanks for sharing. We can leave it there.
      </Text> : null}
      {question ? <Text accessibilityLiveRegion="polite" style={styles.question}>
        {question}
      </Text> : null}
      {question || canAddNote ? <View style={styles.inputRow}>
          <TextInput
            accessibilityLabel={question ? 'Your reply' : 'Optional note'} value={values.reflection_draft ?? ''}
            onChangeText={text => update({ reflection_draft: text })} editable={!locked}
            placeholder={question ? 'Write a reply…' : 'Add a note…'} placeholderTextColor="#AAA5B5"
            multiline maxLength={750} style={styles.input}
          />
          {question ? <Pressable accessibilityRole="button" accessibilityLabel="Send reply"
            disabled={locked || !values.reflection_draft?.trim()} onPress={send}
            style={[styles.send, (locked || !values.reflection_draft?.trim()) && styles.disabled]}>
            <Text style={styles.sendText}>Send</Text>
          </Pressable> : null}
      </View> : null}
      {proposed ? <View style={styles.note}>
        <View style={styles.noteHeader}>
          <Text style={styles.noteLabel}>For your next session</Text>
          {!editingNote ? <Pressable accessibilityRole="button" accessibilityLabel="Edit session note"
            disabled={locked} onPress={() => setEditingNote(true)} style={styles.link}>
            <Text style={styles.linkText}>Edit</Text>
          </Pressable> : null}
        </View>
        {!editingNote ? <Text style={styles.answerText}>{note}</Text> :
          <TextInput value={note ?? ''} accessibilityLabel="Session note" multiline maxLength={750}
            editable={!locked} style={styles.input} onChangeText={text => {
              update(marked
                ? { session_note_draft: text, session_note: text.trim() || null }
                : { session_note_draft: text });
            }} />}
      </View> : null}
      {note?.trim() ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: marked, disabled: locked }}
        disabled={locked} onPress={() => update({ session_note: marked ? null : note.trim() })} style={styles.mark}>
        <Text style={styles.check}>{marked ? '✓' : '○'}</Text>
        <Text style={styles.linkText}>Bring this to my next session</Text>
      </Pressable> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </ScrollView>
    <View style={styles.footer}>
      <Pressable accessibilityRole="button" disabled={locked} onPress={review} style={[styles.finish, locked && styles.disabled]}>
        <Text style={styles.finishText}>{reviewLabel}</Text>
      </Pressable>
    </View>
  </>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 24, gap: 14 },
  link: { alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' },
  linkText: { color: '#D2C1FF', fontSize: 13, fontWeight: '700' },
  ratings: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rating: { borderRadius: 10, backgroundColor: '#312C3B', paddingVertical: 6, paddingHorizontal: 9 },
  ratingText: { color: '#D4D0DD', fontSize: 12 },
  ratingScore: { color: '#E0D2FF', fontWeight: '800' },
  answer: { alignSelf: 'flex-end', maxWidth: '89%', borderRadius: 16, borderBottomRightRadius: 4, backgroundColor: '#40364F', padding: 12 },
  answerText: { color: '#F4EFF9', fontSize: 15, lineHeight: 22 },
  wait: { minHeight: 36, gap: 6 },
  failure: { gap: 1 },
  secondaryText: { color: '#C7C0D3', fontSize: 13, lineHeight: 20 },
  turn: { gap: 8 },
  question: { alignSelf: 'flex-start', maxWidth: '94%', color: '#FAF9FF', fontSize: 16, lineHeight: 23 },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  input: { flex: 1, color: '#FFF', fontSize: 15, minHeight: 50, maxHeight: 146, padding: 12,
    textAlignVertical: 'top', borderRadius: 12, borderWidth: 1, borderColor: '#55515F' },
  send: { minWidth: 62, height: 44, paddingHorizontal: 10, borderRadius: 11, backgroundColor: '#C9B7FF', alignItems: 'center', justifyContent: 'center' },
  sendText: { color: '#24212E', fontSize: 13, fontWeight: '800' },
  closing: { color: '#F4EFF9', fontSize: 15, lineHeight: 22 },
  note: { padding: 13, borderRadius: 14, backgroundColor: '#312C3B', borderWidth: 1, borderColor: '#4A4655', gap: 5 },
  noteHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  noteLabel: { color: '#D2C1FF', fontSize: 13, fontWeight: '800' },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 9, alignSelf: 'flex-start', minHeight: 44 },
  check: { color: '#D2C1FF', fontSize: 19 },
  footer: { borderTopWidth: 1, borderColor: '#423E4C', padding: 12 },
  finish: { backgroundColor: '#C9B7FF', minHeight: 45, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  finishText: { color: '#24212E', fontSize: 13, fontWeight: '800' },
  disabled: { opacity: 0.45 },
  error: { color: '#FFB4AB', fontSize: 13 },
});
