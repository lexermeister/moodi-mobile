import { GuidedActionFooter, guidedStyles } from './GuidedActionUI';
import { Button } from '@/ui/components';
import { theme } from '@/ui/theme';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { appNow } from '../demo/appClock';
import type { RatingEntryValues } from './actionTypes';
import { formatMoodOpening } from './moodPreparationDomain';
import { MoodResponseDots } from './MoodPreparationCloud';
import type { MoodReflection } from './moodReflectionDomain';
import { MEASUREMENTS, type MoodDraftWriter } from './moodWizardDomain';
import { useMoodReflection } from './useMoodReflection';

function ReflectionWait({ startedAt, saving }: { startedAt?: string; saving: boolean }) {
  const [showDots, setShowDots] = useState(false);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const elapsed = startedAt ? Math.max(0, appNow().getTime() - Date.parse(startedAt)) : 0;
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
  manual: boolean;
  locked: boolean;
  error: string | null;
  update: (patch: Partial<RatingEntryValues>) => void;
  onReview: (values: RatingEntryValues) => void;
};

export function MoodReflectionStep({
  actionId, entryId, writer, values, initial, timeZone, ratingPrompt, manual, locked, error, update, onReview,
}: Props) {
  const reflection = useMoodReflection({ actionId, entryId, writer, values, initial, timeZone, manual, locked, update, onReview });
  const { answers, question, pending, unavailable, proposed, complete, canAddNote, note, marked, reviewLabel } = reflection;
  const [editingNote, setEditingNote] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const followReply = useRef(true);
  const ratings = [
    ['Mood', values.mood_label ?? values.mood_value],
    ...MEASUREMENTS.map(item => [item.label, values[item.field]] as const),
  ] as const;

  function send() {
    Keyboard.dismiss();
    reflection.send();
  }

  function review() {
    Keyboard.dismiss();
    reflection.review();
  }

  return <>
    <ScrollView ref={scroll} style={guidedStyles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}
      onScroll={({ nativeEvent: { contentOffset, layoutMeasurement, contentSize } }) => {
        followReply.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 64;
      }}
      scrollEventThrottle={100}
      onContentSizeChange={() => { if (followReply.current) scroll.current?.scrollToEnd({ animated: false }); }}>
      <View style={styles.turn}>
        <Text style={guidedStyles.secondary}>{ratingPrompt}</Text>
        <View style={styles.ratings}>
          {ratings.map(([label, score]) => score == null ? null :
            <View key={label} style={styles.rating}><Text style={styles.ratingText}>{label} <Text style={styles.ratingScore}>{score}</Text></Text></View>)}
        </View>
      </View>
      {values.context ? <View style={styles.answer}><Text style={styles.answerText}>{values.context}</Text></View> : null}
      {answers.map((turn, index) => <View key={turn.question_id ?? index} style={styles.turn}>
        {turn.question ? <Text accessibilityLabel={`Moodi. ${formatMoodOpening(turn.question, timeZone)}`}
          style={guidedStyles.secondary}>{formatMoodOpening(turn.question, timeZone)}</Text> : null}
        <View style={styles.answer}><Text accessibilityLabel={`You. ${turn.answer}`} style={styles.answerText}>{turn.answer}</Text></View>
      </View>)}
      {pending ? <ReflectionWait key={reflection.retryCount} startedAt={reflection.startedAt} saving={reflection.savingDraft} /> : null}
      {unavailable ? <View style={styles.failure}>
        <Text accessibilityLiveRegion="polite" style={styles.secondaryText}>
          {reflection.saveFailed ? 'Couldn’t save your check-in. Try again to send it.'
            : 'Moodi couldn’t prepare a reply. You can try again or review your check-in.'}
        </Text>
        <Pressable accessibilityRole="button" disabled={locked} onPress={reflection.retry} style={styles.link}><Text style={styles.linkText}>Try again</Text></Pressable>
      </View> : null}
      {complete ? <Text accessibilityLiveRegion="polite" style={styles.closing}>
        Thanks for sharing. We can leave it there.
      </Text> : null}
      {question ? <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.question}>
        {question}
      </Text> : null}
      {question || canAddNote ? <View style={styles.inputRow}>
          <TextInput
            accessibilityLabel={question ? 'Your reply' : 'Optional note'} value={values.reflection_draft ?? ''}
            onChangeText={text => update({ reflection_draft: text })} editable={!locked}
            placeholder={question ? 'Write a reply…' : 'Add a note…'} placeholderTextColor="#AAA5B5"
            multiline maxLength={750} style={[styles.input, styles.reply]}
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
            editable={!locked} style={styles.input} onChangeText={reflection.editNote} />}
      </View> : null}
      {note?.trim() ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: marked, disabled: locked }}
        disabled={locked} onPress={reflection.toggleNote} style={styles.mark}>
        <Text style={styles.check}>{marked ? '✓' : '○'}</Text>
        <Text style={[styles.linkText, styles.markLabel]}>Bring this to my next session</Text>
      </Pressable> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </ScrollView>
    <GuidedActionFooter>
      <Button agent variant={question ? 'tertiary' : 'primary'} disabled={locked} label={reviewLabel} onPress={review} />
    </GuidedActionFooter>
  </>;
}

const styles = StyleSheet.create({
  content: guidedStyles.content,
  link: { alignSelf: 'flex-start', minHeight: theme.control.target, justifyContent: 'center' },
  linkText: { color: theme.colors.panelAccent, ...theme.type.secondary, fontWeight: '600' },
  ratings: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rating: { borderRadius: 10, backgroundColor: theme.colors.panelSurface, paddingVertical: 6, paddingHorizontal: 9 },
  ratingText: { color: theme.colors.panelMuted, ...theme.type.caption },
  ratingScore: { color: '#E0D2FF', fontWeight: '800' },
  answer: { alignSelf: 'flex-end', maxWidth: '89%', borderRadius: 16, borderBottomRightRadius: 4, backgroundColor: theme.colors.panelSelected, padding: 12 },
  answerText: { color: theme.colors.panelText, ...theme.type.body },
  wait: { minHeight: 36, gap: 6 },
  failure: { gap: 1 },
  secondaryText: { color: theme.colors.panelMuted, fontSize: 13, lineHeight: 20 },
  turn: { gap: 8 },
  // The question being asked now leads. Answered ones step back to supporting text.
  question: { ...theme.type.section, color: theme.colors.panelText },
  inputRow: { flexDirection: 'row', alignItems: 'stretch', gap: theme.spacing.small },
  input: { ...guidedStyles.input, maxHeight: 146, textAlignVertical: 'top' },
  reply: { flex: 1, minWidth: 0 },
  send: { minWidth: 62, minHeight: theme.control.target, paddingHorizontal: 10, borderRadius: 11, backgroundColor: theme.colors.panelAccent, alignItems: 'center', justifyContent: 'center' },
  sendText: { color: theme.colors.panelInk, ...theme.type.label },
  closing: { color: theme.colors.panelText, ...theme.type.body },
  note: { padding: 13, borderRadius: 14, backgroundColor: theme.colors.panelSurface, borderWidth: 1, borderColor: theme.colors.panelLine, gap: 5 },
  noteHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  noteLabel: { color: theme.colors.panelAccent, ...theme.type.label },
  mark: { flexDirection: 'row', alignItems: 'center', gap: 9, alignSelf: 'flex-start', minHeight: 44 },
  markLabel: { flexShrink: 1 },
  check: { color: theme.colors.panelAccent, fontSize: 19 },
  disabled: { opacity: 0.45 },
  error: guidedStyles.error,
});
